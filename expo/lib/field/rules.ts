import type { FieldRecord } from "./types";

/** Geode Protocol planting cell resolution: one bamboo clump per H3 resolution-14 cell. */
export const GEODE_RES = 14;

/** Random version-4 UUID. The phone has no global crypto; ids only need to be unique per record. */
export function newId(random: () => number = Math.random): string {
  const hex = (n: number) => Array.from({ length: n }, () => Math.floor(random() * 16).toString(16)).join("");
  const variant = (8 + Math.floor(random() * 4)).toString(16);
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${variant}${hex(3)}-${hex(12)}`;
}

/** Deleting from the phone needs two separate confirmations; anything else cancels. */
export type DeleteStep = "closed" | "first" | "second";
export type DeleteEvent = "ask" | "confirm" | "cancel";
export function deleteFlow(step: DeleteStep, event: DeleteEvent): { step: DeleteStep; remove: boolean } {
  if (event === "cancel") return { step: "closed", remove: false };
  if (event === "ask") return { step: "first", remove: false };
  if (step === "first") return { step: "second", remove: false };
  if (step === "second") return { step: "closed", remove: true };
  return { step: "closed", remove: false };
}

/** Records still to upload, oldest first. */
export function waitingToSend(records: FieldRecord[]): FieldRecord[] {
  return records.filter((r) => r.sync === "waiting").sort((a, b) => a.createdAt - b.createdAt);
}

/** "Remove sent files" may only ever touch records the server has confirmed. */
export function sentRecords(records: FieldRecord[]): FieldRecord[] {
  return records.filter((r) => r.sync === "sent");
}

/** The farmer's rule: nothing is registered unless the position is accurate to 8 metres or better. */
export const MIN_ACCURACY_M = 8;
export function canRegister(accuracyM: number | null): boolean {
  return accuracyM != null && accuracyM <= MIN_ACCURACY_M;
}

export type GpsQuality = "good" | "fair" | "weak";
/** Location confidence: high within 4 m, medium up to the 8 m limit, too low beyond it. */
export function gpsQuality(accuracyM: number | null): GpsQuality {
  if (accuracyM == null) return "weak";
  if (accuracyM <= 4) return "good";
  if (canRegister(accuracyM)) return "fair";
  return "weak";
}

/** Metres east and north of an origin, good to centimetres over the tens of metres the grid shows. */
export function metresFrom(origin: { lat: number; lng: number }, lat: number, lng: number) {
  const mLat = 111320;
  const mLng = 111320 * Math.cos((origin.lat * Math.PI) / 180);
  return { east: (lng - origin.lng) * mLng, north: (lat - origin.lat) * mLat };
}

export function latLngAt(origin: { lat: number; lng: number }, east: number, north: number) {
  const mLat = 111320;
  const mLng = 111320 * Math.cos((origin.lat * Math.PI) / 180);
  return { lat: origin.lat + north / mLat, lng: origin.lng + east / mLng };
}

/** The cell code in groups people can read out: 8e283 08280 f1a3f. */
export function groupCell(cell: string): string {
  return cell.replace(/(.{5})(?=.)/g, "$1 ");
}

/** The distances a farmer can pick for a map saved on the phone. */
export const OFFLINE_RADII_KM = [5, 10, 15, 20] as const;
const MAX_OFFLINE_TILES = 8000;

/**
 * What saving a map around a point takes: the square that holds the circle, and the sharpest detail
 * that keeps the download a reasonable size. Bigger areas are saved with less detail.
 */
export function offlineMapPlan(lat: number, lng: number, radiusKm: number) {
  const km = Math.min(20, Math.max(5, radiusKm));
  const r = km * 1000;
  const ne = latLngAt({ lat, lng }, r, r);
  const sw = latLngAt({ lat, lng }, -r, -r);
  const minZoom = 10;
  const tilesAt = (z: number) => {
    const tileM = (40075016.686 * Math.cos((lat * Math.PI) / 180)) / 2 ** z;
    const across = Math.ceil((2 * r) / tileM) + 1;
    return across * across;
  };
  const total = (maxZoom: number) => {
    let n = 0;
    for (let z = minZoom; z <= maxZoom; z++) n += tilesAt(z);
    return n;
  };
  let maxZoom = 18;
  while (maxZoom > 12 && total(maxZoom) > MAX_OFFLINE_TILES) maxZoom--;
  const tiles = total(maxZoom);
  return { radiusKm: km, ne, sw, minZoom, maxZoom, tiles, megabytes: Math.max(10, Math.round((tiles * 0.03) / 10) * 10) };
}
