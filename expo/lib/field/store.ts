import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

import { keepMedia, loadAll, loadGrid, removeRecord, saveGrid, saveRecord } from "./disk";
import { DEFAULT_MIN_SPACING_M, mergeGrid, newId, PLANT_RES, validSpacing, type GridUpdate } from "./rules";
import type { FieldRecord, RecordKind, SharedGrid } from "./types";

export type Language = "en" | "fil";
export interface Settings {
  farmerId: string;
  language: Language;
}

interface State {
  ready: boolean;
  records: FieldRecord[];
  settings: Settings;
  /** Cells registered by any farmer, as last downloaded. Kept on the phone so blocking works with no internet. */
  taken: Set<string>;
  minSpacingM: number;
  gridUpdatedAt: number | null;
}

const SETTINGS_KEY = "bst-field/settings";
let grid: SharedGrid = { cells: [], cursor: null, minSpacingM: DEFAULT_MIN_SPACING_M, updatedAt: null };
let state: State = {
  ready: false,
  records: [],
  settings: { farmerId: "", language: "en" },
  taken: new Set(),
  minSpacingM: DEFAULT_MIN_SPACING_M,
  gridUpdatedAt: null,
};
const listeners = new Set<() => void>();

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
    const records = await loadAll();
    records.sort((a, b) => b.createdAt - a.createdAt);
    try {
      const saved = await loadGrid();
      if (saved) {
        grid = {
          cells: saved.cells.filter((c) => typeof c === "string"),
          cursor: typeof saved.cursor === "string" ? saved.cursor : null,
          minSpacingM: validSpacing(saved.minSpacingM) ? saved.minSpacingM : DEFAULT_MIN_SPACING_M,
          updatedAt: typeof saved.updatedAt === "number" ? saved.updatedAt : null,
        };
      }
    } catch {
      // Without the list the phone still blocks the farmer's own cells and keeps the default distance.
    }
    set({ ready: true, records, settings, taken: new Set(grid.cells), minSpacingM: grid.minSpacingM, gridUpdatedAt: grid.updatedAt });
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
export async function applyGrid(update: GridUpdate) {
  const next = mergeGrid(grid, update, Date.now());
  await saveGrid(next);
  grid = next;
  set({ taken: new Set(next.cells), minSpacingM: next.minSpacingM, gridUpdatedAt: next.updatedAt });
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
  const id = newId();
  const rec: FieldRecord = { ...rest, id, resolution: PLANT_RES, createdAt: Date.now(), sync: "waiting", attempts: 0 };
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
