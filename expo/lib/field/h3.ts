import type * as H3 from "h3-js";

import { fromLocal, insideLocal, toLocal, type LatLng } from "./areas";
import { distanceM, GEODE_RES, PLANT_RES, spotBlock, type SpotBlock } from "./rules";

// h3-js builds a UTF-16 decoder at load. Where the phone's TextDecoder lacks that encoding the load would throw,
// so hide TextDecoder for the load only; h3-js then uses its own decoding.
const g = globalThis as { TextDecoder?: unknown };
const NativeDecoder = g.TextDecoder as (new (encoding: string) => unknown) | undefined;
let hide = false;
if (NativeDecoder) {
  try {
    new NativeDecoder("utf-16le");
    new NativeDecoder("utf8");
  } catch {
    hide = true;
  }
}
if (hide) g.TextDecoder = undefined;
const h3: typeof H3 = require("h3-js");
if (hide) g.TextDecoder = NativeDecoder;

/** The planting point (H3 resolution 15) a position falls in. */
export function cellAt(lat: number, lng: number): string {
  return h3.latLngToCell(lat, lng, PLANT_RES);
}

/** The Geode grid cell (H3 resolution 14) a position falls in: what the map draws. */
export function geodeCellAt(lat: number, lng: number): string {
  return h3.latLngToCell(lat, lng, GEODE_RES);
}

export function cellCentre(cell: string): { lat: number; lng: number } {
  const [lat, lng] = h3.cellToLatLng(cell);
  return { lat, lng };
}

/** The cell and every cell within `rings` steps of it, each with its corner coordinates as [lat, lng]. */
export function cellsAround(cell: string, rings: number): { cell: string; corners: [number, number][] }[] {
  return h3.gridDisk(cell, rings).map((c) => ({ cell: c, corners: h3.cellToBoundary(c) as [number, number][] }));
}

const centres = new Map<string, { lat: number; lng: number }>();
function centreOf(cell: string) {
  let c = centres.get(cell);
  if (!c) {
    if (centres.size > 20000) centres.clear();
    c = cellCentre(cell);
    centres.set(cell, c);
  }
  return c;
}

/** Metres between the centres of two cells. */
export function cellDistanceM(a: string, b: string): number {
  return distanceM(centreOf(a), centreOf(b));
}

/** Metres from a cell's centre to its closest neighbour's centre. The grid is not perfectly even, so this is measured where the farmer stands. */
export function cellStepM(cell: string): number {
  let step = Infinity;
  for (const n of h3.gridDisk(cell, 1)) if (n !== cell) step = Math.min(step, cellDistanceM(cell, n));
  return step;
}

const BUCKET_RES = 12;

export interface Bamboo {
  cell: string;
  lat: number;
  lng: number;
  mine: boolean;
}

/** Every bamboo the phone knows of, the farmer's own and other farmers', findable by place. */
export interface BambooIndex {
  mine: Set<string>;
  taken: Set<string>;
  /** Bamboo whose cell centre is within `metres` of a position. */
  near(lat: number, lng: number, metres: number): (Bamboo & { distanceM: number })[];
  /** Distance from a cell's centre to the nearest other bamboo within `upToM`, or null when there is none. */
  nearestM(cell: string, upToM: number): number | null;
}

/**
 * Bamboo is looked up by the distance between cell centres, whatever resolution a cell was registered at,
 * so spots registered on the older resolution 14 grid keep their distance too.
 */
export function bambooIndex(mine: Set<string>, taken: Set<string>): BambooIndex {
  const buckets = new Map<string, string[]>();
  const add = (cell: string) => {
    let bucket: string;
    try {
      bucket = h3.getResolution(cell) > BUCKET_RES ? h3.cellToParent(cell, BUCKET_RES) : h3.latLngToCell(...h3.cellToLatLng(cell), BUCKET_RES);
    } catch {
      return;
    }
    const list = buckets.get(bucket);
    if (list) list.push(cell);
    else buckets.set(bucket, [cell]);
  };
  for (const c of mine) add(c);
  for (const c of taken) if (!mine.has(c)) add(c);

  const near: BambooIndex["near"] = (lat, lng, metres) => {
    const out: (Bamboo & { distanceM: number })[] = [];
    if (!buckets.size) return out;
    const home = h3.latLngToCell(lat, lng, BUCKET_RES);
    // One ring more than the distance needs: a cell's centre can lie just outside its parent's outline.
    const rings = Math.min(40, Math.ceil(metres / (cellStepM(home) * 0.8)) + 1);
    for (const bucket of h3.gridDisk(home, rings)) {
      const list = buckets.get(bucket);
      if (!list) continue;
      for (const cell of list) {
        const c = centreOf(cell);
        const d = distanceM({ lat, lng }, c);
        if (d <= metres) out.push({ cell, lat: c.lat, lng: c.lng, mine: mine.has(cell), distanceM: d });
      }
    }
    return out;
  };

  return {
    mine,
    taken,
    near,
    nearestM(cell, upToM) {
      const c = centreOf(cell);
      let nearest: number | null = null;
      for (const b of near(c.lat, c.lng, upToM)) if (b.cell !== cell && (nearest == null || b.distanceM < nearest)) nearest = b.distanceM;
      return nearest;
    },
  };
}

/** The rule every bamboo spot passes before it is saved: not already registered, and never closer than the planting distance. */
export function blockFor(cell: string, bamboo: BambooIndex, minSpacingM: number): SpotBlock | null {
  const isMine = bamboo.mine.has(cell);
  return spotBlock({
    mine: isMine,
    taken: !isMine && bamboo.taken.has(cell),
    nearestM: bamboo.nearestM(cell, minSpacingM),
    minSpacingM,
  });
}

/**
 * A tap just inside the keep-clear distance moves to the closest point that keeps it, at most two points away,
 * so the farmer can aim at the edge of the circle. A tap further inside stays where it is and is refused.
 */
export function freeCellNear(cell: string, bamboo: BambooIndex, minSpacingM: number): string {
  if (blockFor(cell, bamboo, minSpacingM)?.reason !== "tooClose") return cell;
  let best = cell;
  let bestD = Infinity;
  for (const c of h3.gridDisk(cell, 2)) {
    if (c === cell || blockFor(c, bamboo, minSpacingM)) continue;
    const d = cellDistanceM(cell, c);
    if (d < bestD) {
      best = c;
      bestD = d;
    }
  }
  return best;
}

/** Keeps clumps placed in one go at the planting distance from each other, whatever the grid does. */
function spacer(origin: LatLng, spacingM: number) {
  const placed: LatLng[] = [];
  const buckets = new Map<string, number[]>();
  return {
    /** Adds the position unless a position already added is closer than the planting distance. */
    add(p: LatLng): boolean {
      const m = toLocal(origin, p);
      const gx = Math.floor(m.x / spacingM);
      const gy = Math.floor(m.y / spacingM);
      for (let i = -2; i <= 2; i++) {
        for (let j = -2; j <= 2; j++) {
          const list = buckets.get(`${gx + i},${gy + j}`);
          if (list) for (const at of list) if (distanceM(placed[at], p) < spacingM) return false;
        }
      }
      const key = `${gx},${gy}`;
      const list = buckets.get(key);
      placed.push(p);
      if (list) list.push(placed.length - 1);
      else buckets.set(key, [placed.length - 1]);
      return true;
    },
  };
}

interface Step {
  i: number;
  j: number;
  x: number;
  y: number;
}

/**
 * Two steps along the planting grid that make the tightest pattern in which every clump keeps the planting distance.
 * Measured on the ground at the plot, because the grid is not perfectly even.
 */
function pattern(anchor: string, at: { i: number; j: number }, centre: LatLng, spacingM: number): [Step, Step] | null {
  const reach = Math.ceil((spacingM * 1.6) / (cellStepM(h3.localIjToCell(anchor, at)) * 0.8));
  // A hair over the distance, so the small unevenness of the grid across a plot never brings two clumps too close.
  const least = spacingM * 1.002;
  const steps: Step[] = [];
  for (let i = -reach; i <= reach; i++) {
    for (let j = -reach; j <= reach; j++) {
      if (!i && !j) continue;
      const m = toLocal(centre, cellCentre(h3.localIjToCell(anchor, { i: at.i + i, j: at.j + j })));
      const d = Math.hypot(m.x, m.y);
      if (d >= least && d <= spacingM * 1.6) steps.push({ i, j, x: m.x, y: m.y });
    }
  }
  let best: [Step, Step] | null = null;
  let bestGround = Infinity;
  for (const a of steps) {
    for (const b of steps) {
      const ground = Math.abs(a.x * b.y - a.y * b.x);
      if (ground < 1 || ground >= bestGround) continue;
      if (Math.hypot(a.x - b.x, a.y - b.y) < least || Math.hypot(a.x + b.x, a.y + b.y) < least) continue;
      best = [a, b];
      bestGround = ground;
    }
  }
  return best;
}

/** Where the planting grid has a seam and its own pattern cannot be followed: rows a little wider apart, each moved to a free point. */
function fillByRows(boundary: LatLng[], spacingM: number, take: (cell: string, p: LatLng) => boolean, skip: () => void) {
  const origin = boundary[0];
  const poly = boundary.map((p) => toLocal(origin, p));
  const xs = poly.map((p) => p.x);
  const ys = poly.map((p) => p.y);
  const gap = spacingM * 1.1;
  const rowGap = (gap * Math.sqrt(3)) / 2;
  let row = 0;
  for (let y = Math.min(...ys); y <= Math.max(...ys); y += rowGap, row++) {
    for (let x = Math.min(...xs) + (row % 2 ? gap / 2 : 0); x <= Math.max(...xs); x += gap) {
      if (!insideLocal(poly, x, y)) continue;
      const p = fromLocal(origin, x, y);
      const cell = cellAt(p.lat, p.lng);
      const options = [cell, ...h3.gridDisk(cell, 1).filter((c) => c !== cell)];
      if (!options.some((c) => take(c, cellCentre(c)))) skip();
    }
  }
}

/**
 * Fill an outline with bamboo: as many clumps as fit with none closer than the planting distance to another,
 * to bamboo any farmer already registered, or outside the outline. Every clump passes the same rule as a single spot.
 * Plots near each other follow the same pattern, so two plots side by side lose no row between them.
 */
export function fillArea(boundary: LatLng[], spacingM: number, bamboo: BambooIndex): { cells: string[]; skipped: number } {
  const cells: string[] = [];
  let skipped = 0;
  if (boundary.length < 3) return { cells, skipped };
  const origin = boundary[0];
  const poly = boundary.map((p) => toLocal(origin, p));
  const space = spacer(origin, spacingM);
  const seen = new Set<string>();
  const take = (cell: string, p: LatLng): boolean => {
    if (seen.has(cell)) return false;
    const m = toLocal(origin, p);
    if (!insideLocal(poly, m.x, m.y)) return false;
    if (blockFor(cell, bamboo, spacingM)) return false;
    if (!space.add(p)) return false;
    seen.add(cell);
    cells.push(cell);
    return true;
  };
  const skip = () => {
    skipped++;
  };

  try {
    const lat = boundary.reduce((s, p) => s + p.lat, 0) / boundary.length;
    const lng = boundary.reduce((s, p) => s + p.lng, 0) / boundary.length;
    const middle = cellAt(lat, lng);
    // One fixed point per stretch of country, so every plot around it counts its steps from the same place.
    const anchor = h3.cellToCenterChild(h3.cellToParent(middle, 5), PLANT_RES);
    const at = h3.cellToLocalIj(anchor, middle);
    const steps = pattern(anchor, at, cellCentre(middle), spacingM);
    if (!steps) throw new Error("no_pattern");
    const [a, b] = steps;
    const det = a.i * b.j - a.j * b.i;
    // How many steps of each kind reach the corners of the outline.
    let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
    for (const p of boundary) {
      const ij = h3.cellToLocalIj(anchor, cellAt(p.lat, p.lng));
      const u = (ij.i * b.j - ij.j * b.i) / det;
      const v = (a.i * ij.j - a.j * ij.i) / det;
      uMin = Math.min(uMin, u);
      uMax = Math.max(uMax, u);
      vMin = Math.min(vMin, v);
      vMax = Math.max(vMax, v);
    }
    for (let u = Math.floor(uMin) - 1; u <= Math.ceil(uMax) + 1; u++) {
      for (let v = Math.floor(vMin) - 1; v <= Math.ceil(vMax) + 1; v++) {
        const cell = h3.localIjToCell(anchor, { i: u * a.i + v * b.i, j: u * a.j + v * b.j });
        const p = cellCentre(cell);
        const m = toLocal(origin, p);
        if (!insideLocal(poly, m.x, m.y)) continue;
        if (!take(cell, p)) skip();
      }
    }
  } catch {
    cells.length = 0;
    skipped = 0;
    seen.clear();
    const again = spacer(origin, spacingM);
    fillByRows(
      boundary,
      spacingM,
      (cell, p) => {
        if (seen.has(cell)) return false;
        const m = toLocal(origin, p);
        if (!insideLocal(poly, m.x, m.y) || blockFor(cell, bamboo, spacingM) || !again.add(p)) return false;
        seen.add(cell);
        cells.push(cell);
        return true;
      },
      skip,
    );
  }
  return { cells, skipped };
}
