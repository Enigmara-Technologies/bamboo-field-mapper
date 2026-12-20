import type * as H3 from "h3-js";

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
