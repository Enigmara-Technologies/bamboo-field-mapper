import AsyncStorage from "@react-native-async-storage/async-storage";

import type { AreaRecord, FieldRecord, SharedGrid } from "./types";

// Browser build only: records sit in browser storage, and a photo keeps the address the browser gave it.
const KEY = "bst-field/records";
const MEDIA_KEY = "bst-field/media";

async function read<T>(key: string): Promise<Record<string, T>> {
  try {
    return JSON.parse((await AsyncStorage.getItem(key)) ?? "{}");
  } catch {
    return {};
  }
}

let media: Record<string, string> = {};

export async function loadAll(): Promise<FieldRecord[]> {
  media = await read<string>(MEDIA_KEY);
  return Object.values(await read<FieldRecord>(KEY));
}

export async function saveRecord(rec: FieldRecord): Promise<void> {
  const all = await read<FieldRecord>(KEY);
  all[rec.id] = rec;
  await AsyncStorage.setItem(KEY, JSON.stringify(all));
}

export async function keepMedia(sourceUri: string, name: string): Promise<void> {
  media[name] = sourceUri;
  await AsyncStorage.setItem(MEDIA_KEY, JSON.stringify(media));
}

export function mediaUri(name: string): string {
  return media[name] ?? "";
}

export async function removeRecord(rec: FieldRecord): Promise<void> {
  const all = await read<FieldRecord>(KEY);
  delete all[rec.id];
  await AsyncStorage.setItem(KEY, JSON.stringify(all));
  if (rec.mediaName) {
    delete media[rec.mediaName];
    await AsyncStorage.setItem(MEDIA_KEY, JSON.stringify(media));
  }
}

const GRID_KEY = "bst-field/shared-grid";

export async function loadGrid(): Promise<SharedGrid | null> {
  try {
    const parsed = JSON.parse((await AsyncStorage.getItem(GRID_KEY)) ?? "null");
    return parsed && Array.isArray(parsed.cells) ? (parsed as SharedGrid) : null;
  } catch {
    return null;
  }
}

export async function saveGrid(grid: SharedGrid): Promise<void> {
  await AsyncStorage.setItem(GRID_KEY, JSON.stringify(grid));
}

const AREAS_KEY = "bst-field/areas";

export async function loadAreas(): Promise<AreaRecord[]> {
  return Object.values(await read<AreaRecord>(AREAS_KEY));
}

export async function saveArea(area: AreaRecord): Promise<void> {
  const all = await read<AreaRecord>(AREAS_KEY);
  all[area.id] = area;
  await AsyncStorage.setItem(AREAS_KEY, JSON.stringify(all));
}

export async function removeArea(id: string): Promise<void> {
  const all = await read<AreaRecord>(AREAS_KEY);
  delete all[id];
  await AsyncStorage.setItem(AREAS_KEY, JSON.stringify(all));
}
