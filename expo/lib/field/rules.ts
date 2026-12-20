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

export type GpsQuality = "good" | "fair" | "weak";
/** A planting cell is about 3 m across, so only a fix within 5 m reliably names the cell. */
export function gpsQuality(accuracyM: number | null): GpsQuality {
  if (accuracyM == null) return "weak";
  if (accuracyM <= 5) return "good";
  if (accuracyM <= 12) return "fair";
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
