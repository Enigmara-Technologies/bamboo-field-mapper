import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

import { keepMedia, loadAll, loadGrid, removeRecord, saveGrid, saveRecord } from "./disk";
import {
  DEFAULT_CURRENCY, DEFAULT_MIN_SPACING_M, DEFAULT_PAYMENT_MONTHS, farmerStats, mergeGrid, newId, PLANT_RES,
  validCurrency, validMonths, validRate, validSpacing, type GridUpdate,
} from "./rules";
import type { Farmer, FieldRecord, RecordKind, SharedGrid } from "./types";

export type Language = "en" | "fil";
export interface Settings {
  /** The farmer signed in right now; empty when nobody is. */
  farmerId: string;
  language: Language;
  /** Everyone who has signed in on this phone. */
  farmers: Farmer[];
  /** When the signed-in farmer last signed in or confirmed it is still them. */
  activeSince: number | null;
}

interface State {
  ready: boolean;
  /** True once whoever holds the phone has passed the start screen since the app opened. Never kept. */
  entered: boolean;
  records: FieldRecord[];
  settings: Settings;
  /** Cells registered by any farmer, as last downloaded. Kept on the phone so blocking works with no internet. */
  taken: Set<string>;
  minSpacingM: number;
  gridUpdatedAt: number | null;
  /** Null until the server has sent BST's amount per clump. */
  ratePerClump: number | null;
  currency: string;
  paymentMonths: number;
}

const SETTINGS_KEY = "bst-field/settings";
let grid: SharedGrid = { cells: [], cursor: null, minSpacingM: DEFAULT_MIN_SPACING_M, updatedAt: null };
let state: State = {
  ready: false,
  entered: false,
  records: [],
  settings: { farmerId: "", language: "en", farmers: [], activeSince: null },
  taken: new Set(),
  minSpacingM: DEFAULT_MIN_SPACING_M,
  gridUpdatedAt: null,
  ratePerClump: null,
  currency: DEFAULT_CURRENCY,
  paymentMonths: DEFAULT_PAYMENT_MONTHS,
};
const listeners = new Set<() => void>();

const gridView = (g: SharedGrid) => ({
  taken: new Set(g.cells),
  minSpacingM: g.minSpacingM,
  gridUpdatedAt: g.updatedAt,
  ratePerClump: g.ratePerClump ?? null,
  currency: g.currency ?? DEFAULT_CURRENCY,
  paymentMonths: g.paymentMonths ?? DEFAULT_PAYMENT_MONTHS,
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
    try {
      const raw = await AsyncStorage.getItem(SETTINGS_KEY);
      if (raw) settings = { ...settings, ...JSON.parse(raw) };
    } catch {
      // Defaults stand.
    }
    if (!Array.isArray(settings.farmers)) settings.farmers = [];
    let changed = false;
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
        };
      }
    } catch {
      // Without the list the phone still blocks the farmer's own cells and keeps the default distance.
    }
    set({ ready: true, records, settings, ...gridView(grid) });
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
  if (stats && state.settings.farmers.some((f) => f.id === farmerId)) {
    await updateSettings({ farmers: state.settings.farmers.map((f) => (f.id === farmerId ? { ...f, stats } : f)) });
  }
}

/** The farmer signed in right now, or null. */
export function activeFarmer(s: State = state): Farmer | null {
  return s.settings.farmers.find((f) => f.id === s.settings.farmerId) ?? null;
}

/** Sign a farmer in on this phone. Works with no internet; the server checks the ID when records arrive. */
export async function signIn(input: { id: string; name: string; temporary?: boolean }) {
  const known = state.settings.farmers.find((f) => f.id === input.id);
  const farmer: Farmer = { ...known, ...input, name: input.name || known?.name || "", addedAt: known?.addedAt ?? Date.now() };
  const farmers = [...state.settings.farmers.filter((f) => f.id !== input.id), farmer];
  await updateSettings({ farmers, farmerId: input.id, activeSince: Date.now() });
  set({ entered: true });
  // Anything recorded before sign-in existed belongs to the first farmer who signs in.
  const records = [...state.records];
  await claimUnowned(records, input.id);
  set({ records });
}

/** Nothing is removed: the farmer's records stay on the phone under their ID until they are sent. */
export async function signOut() {
  await updateSettings({ farmerId: "", activeSince: null });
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
