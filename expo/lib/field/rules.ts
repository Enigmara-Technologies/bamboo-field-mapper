import { plotClumps } from "./areas";
import type { AreaRecord, FarmerStats, FieldRecord, Helper, RejectReason, SharedGrid } from "./types";

/** The Geode Protocol grid drawn on the map: H3 resolution 14. */
export const GEODE_RES = 14;
/** Bamboo points and everything recorded sit on the finer H3 resolution 15 grid (about 1 m), so the planting distance can be kept closely everywhere. */
export const PLANT_RES = 15;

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

/** A position older than this is no longer where the phone is: the farmer may have walked on, or the signal is gone. */
export const FIX_MAX_AGE_MS = 15000;
export function fixIsFresh(at: number, now: number): boolean {
  return now - at >= 0 && now - at <= FIX_MAX_AGE_MS;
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

/** Bamboo is planted this far apart, centre to centre, until the server says otherwise. */
export const DEFAULT_MIN_SPACING_M = 5.5;

/** Ground distance in metres between two positions. */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.sqrt(h));
}

/** A planting distance from the server is used only when it is a sensible number of metres. */
export function validSpacing(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 1 && value <= 50;
}

/** The farmer's own bamboo cells. A spot the server turned down is not a bamboo. */
export function myCells(records: FieldRecord[]): Set<string> {
  return new Set(records.filter((r) => r.kind === "spot" && r.sync !== "rejected").map((r) => r.cell));
}

export type SpotBlock =
  | { reason: "mine" }
  | { reason: "taken" }
  | { reason: "tooClose"; distanceM: number };

/**
 * Whether a bamboo may be registered in a cell, given the distance to the nearest bamboo of any farmer.
 * Never closer than the planting distance: exactly the distance is allowed, anything under it is not.
 */
export function spotBlock(input: { mine: boolean; taken: boolean; nearestM: number | null; minSpacingM: number }): SpotBlock | null {
  if (input.mine) return { reason: "mine" };
  if (input.taken) return { reason: "taken" };
  if (input.nearestM != null && input.nearestM < input.minSpacingM) return { reason: "tooClose", distanceM: input.nearestM };
  return null;
}

export interface GridUpdate {
  /** True when `cells` is the whole list and replaces what the phone has. */
  full?: unknown;
  cells?: unknown;
  removed?: unknown;
  cursor?: unknown;
  minSpacingM?: unknown;
  monthlyRatePerClump?: unknown;
  currency?: unknown;
  paymentMonths?: unknown;
  farmer?: unknown;
  facilitators?: unknown;
}

const isCell = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{15}$/.test(v);

/** Fold one answer from the server into the list kept on the phone. Anything malformed in it is ignored. */
export function mergeGrid(current: SharedGrid, update: GridUpdate, now: number): SharedGrid {
  const cells = new Set(update.full === true ? [] : current.cells);
  if (Array.isArray(update.cells)) for (const c of update.cells) if (isCell(c)) cells.add(c);
  if (Array.isArray(update.removed)) for (const c of update.removed) if (isCell(c)) cells.delete(c);
  return {
    cells: [...cells],
    cursor: typeof update.cursor === "string" && update.cursor ? update.cursor : current.cursor,
    minSpacingM: validSpacing(update.minSpacingM) ? update.minSpacingM : current.minSpacingM,
    updatedAt: now,
    ratePerClump: validRate(update.monthlyRatePerClump) ? update.monthlyRatePerClump : (current.ratePerClump ?? null),
    currency: validCurrency(update.currency) ? update.currency : (current.currency ?? DEFAULT_CURRENCY),
    paymentMonths: validMonths(update.paymentMonths) ? update.paymentMonths : (current.paymentMonths ?? DEFAULT_PAYMENT_MONTHS),
    // The server sends the whole list each time; an answer without one keeps what the phone has.
    helpers: helperList(update.facilitators) ?? current.helpers ?? [],
  };
}

/** Why the server turned a spot down, when it says so in a way the phone understands. */
export function rejectReason(value: unknown): RejectReason | null {
  return value === "cell_taken" || value === "too_close" ? value : null;
}

/** What a clump pays each month until the server sends BST's own figure, and for how long. */
export const DEFAULT_RATE_PER_CLUMP = 7.8;
export const DEFAULT_CURRENCY = "PHP";
export const DEFAULT_PAYMENT_MONTHS = 60;

export function validRate(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1000000;
}
export function validCurrency(value: unknown): value is string {
  return typeof value === "string" && /^[A-Z]{3}$/.test(value);
}
export function validMonths(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 600;
}

/**
 * BST gives every user an ID of 8 capital letters and digits, without the letters that are easy to misread (I, L, O, U).
 * Typed IDs are cleaned the way people write them: spaces and dashes dropped, O read as 0, I and L read as 1.
 */
export const FARMER_ID_LENGTH = 8;
export function normaliseFarmerId(raw: string): string {
  return raw.replace(/[\s-]+/g, "").toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1");
}
export function validFarmerId(id: string): boolean {
  return /^[0-9A-HJKMNP-TV-Z]{8}$/.test(id);
}
/** The facilitators and ambassadors the server lists, or null when it sent no list. Entries it got wrong are left out. */
export function helperList(value: unknown): Helper[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const out: Helper[] = [];
  for (const v of value as { id?: unknown; name?: unknown; place?: unknown; role?: unknown }[]) {
    if (!v || typeof v.id !== "string" || !validFarmerId(v.id) || seen.has(v.id)) continue;
    if (typeof v.name !== "string" || !v.name.trim()) continue;
    seen.add(v.id);
    out.push({
      id: v.id,
      name: v.name.trim(),
      place: typeof v.place === "string" && v.place.trim() ? v.place.trim() : undefined,
      role: v.role === "ambassador" ? "ambassador" : "facilitator",
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** An ID in the groups people read out: 7K9N 4M2B. IDs of another shape are shown as they are. */
export function groupFarmerId(id: string): string {
  return validFarmerId(id) ? `${id.slice(0, 4)} ${id.slice(4)}` : id;
}

/** An ID made on the phone for a farmer who has none yet. The server links it to the real farmer later. */
export function temporaryFarmerId(random: () => number = Math.random): string {
  return `NEW-${newId(random).replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

/** What one farmer recorded. Each record belongs to whoever was signed in when it was made. */
export function farmerRecords(records: FieldRecord[], farmerId: string): FieldRecord[] {
  return farmerId ? records.filter((r) => r.farmerId === farmerId) : [];
}

/** Bamboo cells on this phone that belong to someone other than the signed-in farmer: blocked like any other farmer's. */
export function otherFarmersCells(records: FieldRecord[], farmerId: string): Set<string> {
  return new Set(records.filter((r) => r.kind === "spot" && r.sync !== "rejected" && r.farmerId !== farmerId).map((r) => r.cell));
}

/**
 * How many clumps a farmer has registered: what the server holds for them, plus what is still waiting on this phone.
 * The server's figure also counts spots sent from other phones or already removed from this one.
 */
export function clumpCount(records: FieldRecord[], farmerId: string, serverRegistered: number | null, areas: AreaRecord[] = []): number {
  const spots = farmerRecords(records, farmerId).filter((r) => r.kind === "spot");
  const plots = plotClumps(areas, farmerId);
  const sent = spots.filter((r) => r.sync === "sent").length + plots.sent;
  const waiting = spots.filter((r) => r.sync === "waiting").length + plots.waiting;
  // Plots the farmer deleted here are still in the server's figure until it has been told.
  return Math.max(sent, (serverRegistered ?? 0) - plots.gone) + waiting;
}

/** Estimated pay: clumps times the monthly amount per clump, and the same over the whole payment period. */
export function estimateEarnings(clumps: number, ratePerClump: number, months: number): { monthly: number; total: number } {
  const monthly = Math.round(clumps * ratePerClump * 100) / 100;
  return { monthly, total: Math.round(monthly * months * 100) / 100 };
}

const currencySigns: Record<string, string> = { PHP: "₱", USD: "$", EUR: "€", IDR: "Rp ", KES: "KSh ", UGX: "USh " };
/** 5616 → "₱5,616.00". Written out by hand so every phone shows the same thing. */
export function formatMoney(amount: number, currency: string): string {
  const [whole, cents] = Math.abs(amount).toFixed(2).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${amount < 0 ? "-" : ""}${currencySigns[currency] ?? `${currency} `}${grouped}.${cents}`;
}

/** After this long without activity the phone asks whether the same farmer still holds it. */
export const WHO_CHECK_AFTER_MS = 6 * 60 * 60 * 1000;
export function needsWhoCheck(lastActiveAt: number | null, now: number): boolean {
  return lastActiveAt != null && now - lastActiveAt >= WHO_CHECK_AFTER_MS;
}

/** What the server says about the signed-in farmer, when it says it in a way the phone understands. */
export function farmerStats(value: unknown, now: number): FarmerStats | null {
  if (!value || typeof value !== "object") return null;
  const v = value as { status?: unknown; clumps?: { registered?: unknown; approved?: unknown } };
  if (v.status !== "active" && v.status !== "pending" && v.status !== "unknown") return null;
  const count = (n: unknown) => (typeof n === "number" && Number.isInteger(n) && n >= 0 ? n : 0);
  return { status: v.status, registered: count(v.clumps?.registered), approved: count(v.clumps?.approved), at: now };
}

/**
 * What happens to sending when the phone looks for the server. Records go out only after the farmer agreed;
 * when a connection appears and records are waiting, the phone asks. With nothing waiting, later records go out by themselves.
 * `was` is null until the first look after the app opened.
 */
export function connectionStep(was: boolean | null, agreed: boolean, online: boolean, waiting: number): { agreed: boolean; ask: boolean } {
  if (!online) return { agreed: false, ask: false };
  if (was === true) return { agreed, ask: false };
  return waiting > 0 ? { agreed: false, ask: true } : { agreed: true, ask: false };
}

/** How far a send has come, 0 to 100: records confirmed by the server plus the part of the one going up now. */
export function sendPercent(done: number, total: number, part: number): number {
  if (total <= 0) return 100;
  const p = Math.min(1, Math.max(0, part));
  return Math.min(100, Math.max(0, Math.floor(((done + (done < total ? p : 0)) / total) * 100)));
}
