import type { AreaRecord } from "./types";

export interface LatLng {
  lat: number;
  lng: number;
}
export interface XY {
  x: number;
  y: number;
}

// The same Earth radius as distanceM in rules.ts, so metres drawn and metres measured agree.
const M_PER_DEG = (Math.PI / 180) * 6371008.8;

/** Metres east (x) and north (y) of an origin. Good to centimetres over the few kilometres a plot spans. */
export function toLocal(origin: LatLng, p: LatLng): XY {
  return { x: (p.lng - origin.lng) * M_PER_DEG * Math.cos((origin.lat * Math.PI) / 180), y: (p.lat - origin.lat) * M_PER_DEG };
}
export function fromLocal(origin: LatLng, x: number, y: number): LatLng {
  return { lat: origin.lat + y / M_PER_DEG, lng: origin.lng + x / (M_PER_DEG * Math.cos((origin.lat * Math.PI) / 180)) };
}

/** Ground area of an outline in square metres. */
export function areaM2(boundary: LatLng[]): number {
  if (boundary.length < 3) return 0;
  const pts = boundary.map((p) => toLocal(boundary[0], p));
  let twice = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    twice += a.x * b.y - b.x * a.y;
  }
  return Math.abs(twice) / 2;
}

/** 23500 m² → "2.35". Under a tenth of a hectare three decimals, so a small plot does not read as 0. */
export function formatHa(m2: number): string {
  const ha = m2 / 10000;
  return ha.toFixed(ha < 0.1 ? 3 : 2);
}

/** 20416 → "20,416". Written out by hand so every phone shows the same thing. */
export function formatCount(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

const turn = (a: XY, b: XY, c: XY) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
function segmentsCross(a: XY, b: XY, c: XY, d: XY): boolean {
  const d1 = turn(c, d, a);
  const d2 = turn(c, d, b);
  const d3 = turn(a, b, c);
  const d4 = turn(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** True when two sides of the outline cross: such a shape has no clear inside. */
export function crossesItself(boundary: LatLng[]): boolean {
  const n = boundary.length;
  if (n < 4) return false;
  const pts = boundary.map((p) => toLocal(boundary[0], p));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      // Neighbouring sides share a corner and cannot cross.
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (segmentsCross(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return true;
    }
  }
  return false;
}

/** Whether a point lies inside an outline, both in the same local metres. */
export function insideLocal(poly: XY[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** One plot may be this large; bigger land is drawn as several plots. */
export const MAX_PLOT_HA = 100;
/** Corners closer than this are the same corner. */
export const MIN_CORNER_GAP_M = 1;

export type OutlineProblem = "tooFew" | "crosses" | "tooBig";
/** What stops an outline from being a plot, or null when it can be filled with bamboo. */
export function outlineProblem(boundary: LatLng[]): OutlineProblem | null {
  if (boundary.length < 3) return "tooFew";
  if (crossesItself(boundary)) return "crosses";
  if (areaM2(boundary) < 1) return "tooFew";
  if (areaM2(boundary) > MAX_PLOT_HA * 10000) return "tooBig";
  return null;
}

/** The middle of each side, where a new corner can be added. Side i runs from corner i to the next one. */
export function midpoints(boundary: LatLng[]): LatLng[] {
  if (boundary.length < 2) return [];
  const sides = boundary.length === 2 ? 1 : boundary.length;
  return Array.from({ length: sides }, (_, i) => {
    const a = boundary[i];
    const b = boundary[(i + 1) % boundary.length];
    return { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
  });
}

export type Hit = { kind: "corner"; index: number } | { kind: "side"; index: number };
/** What a tap landed on: a corner first, then the middle of a side, within `radiusM` of the tap. The closest wins. */
export function hitOutline(boundary: LatLng[], tap: LatLng, radiusM: number): Hit | null {
  const closest = (points: LatLng[]) => {
    let best = -1;
    let bestD = radiusM;
    points.forEach((p, i) => {
      const m = toLocal(tap, p);
      const d = Math.hypot(m.x, m.y);
      if (d <= bestD) {
        best = i;
        bestD = d;
      }
    });
    return best;
  };
  const corner = closest(boundary);
  if (corner >= 0) return { kind: "corner", index: corner };
  const side = closest(midpoints(boundary));
  return side >= 0 ? { kind: "side", index: side } : null;
}

/** Plots that are still the farmer's: a plot deleted on the phone only waits here until the server has been told. */
export function livePlots(areas: AreaRecord[], farmerId: string): AreaRecord[] {
  return farmerId ? areas.filter((a) => a.farmerId === farmerId && !a.deleted).sort((a, b) => a.number - b.number) : [];
}

/** The app numbers a farmer's plots itself: one more than the highest number that farmer has on this phone. */
export function nextPlotNumber(areas: AreaRecord[], farmerId: string): number {
  return areas.reduce((max, a) => (a.farmerId === farmerId && a.number > max ? a.number : max), 0) + 1;
}

/** Bamboo cells inside the signed-in farmer's plots, leaving one plot out while it is being redrawn. */
export function plotCells(areas: AreaRecord[], farmerId: string, except?: string): Set<string> {
  const out = new Set<string>();
  for (const a of areas) if (a.farmerId === farmerId && !a.deleted && a.id !== except) for (const c of a.cells) out.add(c);
  return out;
}

/** Bamboo cells inside plots other farmers drew on this phone: blocked like any other farmer's. */
export function otherPlotCells(areas: AreaRecord[], farmerId: string): Set<string> {
  const out = new Set<string>();
  for (const a of areas) if (a.farmerId !== farmerId && !a.deleted) for (const c of a.cells) out.add(c);
  return out;
}

/** Plots still to upload, oldest change first: new ones, changed ones, and deleted ones the server still holds. */
export function waitingPlots(areas: AreaRecord[]): AreaRecord[] {
  return areas.filter((a) => a.sync === "waiting").sort((a, b) => a.updatedAt - b.updatedAt);
}

/**
 * Clumps in a farmer's plots, split the way single spots are counted: what the server holds, and what still waits on this phone.
 * `gone` is what the server still counts for plots the farmer has deleted here.
 */
export function plotClumps(areas: AreaRecord[], farmerId: string): { sent: number; waiting: number; gone: number } {
  let sent = 0;
  let waiting = 0;
  let gone = 0;
  for (const a of areas) {
    if (a.farmerId !== farmerId) continue;
    const held = a.sentCells ?? 0;
    if (a.deleted) {
      gone += held;
    } else if (a.sync === "sent") {
      sent += a.cells.length;
    } else {
      sent += Math.min(held, a.cells.length);
      waiting += Math.max(0, a.cells.length - held);
    }
  }
  return { sent, waiting, gone };
}

/** What the server says about a plot it received, when it says it in a way the phone understands. */
export function plotAnswer(body: unknown, area: { id: string; revision: number }): { refused: string[] } | null {
  if (!body || typeof body !== "object") return null;
  const b = body as { ok?: unknown; id?: unknown; revision?: unknown; refused?: unknown };
  // Only the server's own confirmation of this exact plot and version counts.
  if (b.ok !== true || b.id !== area.id || b.revision !== area.revision) return null;
  return { refused: Array.isArray(b.refused) ? b.refused.filter((c): c is string => typeof c === "string") : [] };
}

/**
 * What to do with a plot once the server has confirmed the version that was sent.
 * "takeBack": the farmer deleted the plot while it went up, so the server now holds a plot the phone no longer has;
 * it must be told to remove it.
 */
export type AfterSend = "nothing" | "takeBack" | "drop" | "mark";
export function plotAfterSend(sent: { revision: number; deleted?: boolean }, now: { revision: number } | undefined): AfterSend {
  if (!now) return sent.deleted ? "nothing" : "takeBack";
  // The farmer changed the plot while it went up: the newer version still waits.
  if (now.revision !== sent.revision) return "nothing";
  return sent.deleted ? "drop" : "mark";
}
