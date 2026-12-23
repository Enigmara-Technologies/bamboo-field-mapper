import * as FS from "expo-file-system/legacy";

import type { AreaRecord, FieldRecord, SharedGrid } from "./types";

// Everything lives in the app's document folder: the system never clears it, and it survives restarts and updates.
const ROOT = `${FS.documentDirectory}bst-field/`;
const RECORDS = `${ROOT}records/`;
const MEDIA = `${ROOT}media/`;
const AREAS = `${ROOT}areas/`;

async function ensure() {
  await FS.makeDirectoryAsync(RECORDS, { intermediates: true });
  await FS.makeDirectoryAsync(MEDIA, { intermediates: true });
  await FS.makeDirectoryAsync(AREAS, { intermediates: true });
}

async function readRecord(uri: string): Promise<FieldRecord | null> {
  try {
    const parsed = JSON.parse(await FS.readAsStringAsync(uri));
    return parsed && typeof parsed.id === "string" ? (parsed as FieldRecord) : null;
  } catch {
    return null;
  }
}

/** Every record on the phone. An unreadable file is left where it is, never removed. */
export async function loadAll(): Promise<FieldRecord[]> {
  await ensure();
  const names = await FS.readDirectoryAsync(RECORDS);
  const done = new Set(names.filter((n) => n.endsWith(".json")));
  const out: FieldRecord[] = [];
  for (const name of names) {
    if (name.endsWith(".json")) {
      const rec = await readRecord(RECORDS + name);
      if (rec) out.push(rec);
    } else if (name.endsWith(".json.tmp") && !done.has(name.slice(0, -4))) {
      // The phone stopped between writing and renaming: the temporary file is the record.
      const rec = await readRecord(RECORDS + name);
      if (rec) {
        await FS.moveAsync({ from: RECORDS + name, to: RECORDS + name.slice(0, -4) });
        out.push(rec);
      }
    }
  }
  return out;
}

/** Write to a temporary file first, then swap it in, so a power cut never leaves half a record. */
export async function saveRecord(rec: FieldRecord): Promise<void> {
  await ensure();
  const final = `${RECORDS}${rec.id}.json`;
  const tmp = `${final}.tmp`;
  const body = JSON.stringify(rec);
  await FS.writeAsStringAsync(tmp, body);
  if ((await FS.readAsStringAsync(tmp)) !== body) throw new Error("record_not_written");
  await FS.deleteAsync(final, { idempotent: true });
  await FS.moveAsync({ from: tmp, to: final });
}

/** Copy a new photo or video into the app's own folder and check the copy before trusting it. */
export async function keepMedia(sourceUri: string, name: string): Promise<void> {
  await ensure();
  const to = MEDIA + name;
  await FS.copyAsync({ from: sourceUri, to });
  const info = await FS.getInfoAsync(to);
  if (!info.exists || !info.size) throw new Error("media_not_written");
  // The camera's temporary copy is no longer needed once ours is confirmed.
  FS.deleteAsync(sourceUri, { idempotent: true }).catch(() => {});
}

export function mediaUri(name: string): string {
  return MEDIA + name;
}

export async function removeRecord(rec: FieldRecord): Promise<void> {
  await FS.deleteAsync(`${RECORDS}${rec.id}.json`, { idempotent: true });
  await FS.deleteAsync(`${RECORDS}${rec.id}.json.tmp`, { idempotent: true });
  if (rec.mediaName) await FS.deleteAsync(MEDIA + rec.mediaName, { idempotent: true });
}

const GRID = `${ROOT}shared-grid.json`;

/** The list of cells other farmers registered, as last downloaded. Null until the first download. */
export async function loadGrid(): Promise<SharedGrid | null> {
  await ensure();
  for (const uri of [GRID, `${GRID}.tmp`]) {
    try {
      const parsed = JSON.parse(await FS.readAsStringAsync(uri));
      if (parsed && Array.isArray(parsed.cells)) return parsed as SharedGrid;
    } catch {
      // Try the next copy.
    }
  }
  return null;
}

export async function saveGrid(grid: SharedGrid): Promise<void> {
  await ensure();
  const tmp = `${GRID}.tmp`;
  const body = JSON.stringify(grid);
  await FS.writeAsStringAsync(tmp, body);
  if ((await FS.readAsStringAsync(tmp)).length !== body.length) throw new Error("grid_not_written");
  await FS.deleteAsync(GRID, { idempotent: true });
  await FS.moveAsync({ from: tmp, to: GRID });
}

/** Every plot on the phone. Kept like records: one file each, and an unreadable file is left where it is. */
export async function loadAreas(): Promise<AreaRecord[]> {
  await ensure();
  const names = await FS.readDirectoryAsync(AREAS);
  const done = new Set(names.filter((n) => n.endsWith(".json")));
  const out: AreaRecord[] = [];
  const read = async (uri: string): Promise<AreaRecord | null> => {
    try {
      const parsed = JSON.parse(await FS.readAsStringAsync(uri));
      return parsed && typeof parsed.id === "string" && Array.isArray(parsed.cells) && Array.isArray(parsed.boundary) ? (parsed as AreaRecord) : null;
    } catch {
      return null;
    }
  };
  for (const name of names) {
    if (name.endsWith(".json")) {
      const area = await read(AREAS + name);
      if (area) out.push(area);
    } else if (name.endsWith(".json.tmp") && !done.has(name.slice(0, -4))) {
      // The phone stopped between writing and renaming: the temporary file is the plot.
      const area = await read(AREAS + name);
      if (area) {
        await FS.moveAsync({ from: AREAS + name, to: AREAS + name.slice(0, -4) });
        out.push(area);
      }
    }
  }
  return out;
}

/** Written to a temporary file and checked before it replaces the plot's file, so a power cut never leaves half a plot. */
export async function saveArea(area: AreaRecord): Promise<void> {
  await ensure();
  const final = `${AREAS}${area.id}.json`;
  const tmp = `${final}.tmp`;
  const body = JSON.stringify(area);
  await FS.writeAsStringAsync(tmp, body);
  if ((await FS.readAsStringAsync(tmp)) !== body) throw new Error("area_not_written");
  await FS.deleteAsync(final, { idempotent: true });
  await FS.moveAsync({ from: tmp, to: final });
}

export async function removeArea(id: string): Promise<void> {
  await FS.deleteAsync(`${AREAS}${id}.json`, { idempotent: true });
  await FS.deleteAsync(`${AREAS}${id}.json.tmp`, { idempotent: true });
}
