import type * as H3 from "h3-js";

import { bestSpacing, distanceM, GEODE_RES, spotBlock, type SpotBlock } from "./rules";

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

export function cellAt(lat: number, lng: number): string {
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

/** How many rings of cells around a cell must be searched to be sure of finding every cell centre within `metres`. */
export function ringsWithin(cell: string, metres: number): number {
  return Math.min(40, Math.max(1, Math.ceil(metres / (cellStepM(cell) * 0.8))));
}

/** Distance to the nearest bamboo cell of any farmer within `rings` cells, the cell itself left out. */
export function nearestBambooM(cell: string, mine: Set<string>, taken: Set<string>, rings: number): number | null {
  let nearest: number | null = null;
  for (const n of h3.gridDisk(cell, rings)) {
    if (n === cell || (!mine.has(n) && !taken.has(n))) continue;
    const d = cellDistanceM(cell, n);
    if (nearest == null || d < nearest) nearest = d;
  }
  return nearest;
}

/** The rule every bamboo spot passes before it is saved: not already registered, and never closer than the planting distance. */
export function blockFor(cell: string, mine: Set<string>, taken: Set<string>, minSpacingM: number): SpotBlock | null {
  const isMine = mine.has(cell);
  return spotBlock({
    mine: isMine,
    taken: !isMine && taken.has(cell),
    nearestM: nearestBambooM(cell, mine, taken, ringsWithin(cell, minSpacingM)),
    minSpacingM,
  });
}

export type CellState = "mine" | "taken" | "tooClose" | "next";

/**
 * What to draw for each cell on screen: the farmer's own bamboo, another farmer's, cells too close to a bamboo,
 * and the cells at the right distance for the next one. Free cells further away are left out.
 */
export function cellStates(cells: string[], mine: Set<string>, taken: Set<string>, minSpacingM: number): Map<string, CellState> {
  const out = new Map<string, CellState>();
  const first = cells[0];
  if (!first || (!mine.size && !taken.size)) return out;
  const step = cellStepM(first);
  const lattice = h3.gridDisk(first, ringsWithin(first, minSpacingM + step)).map((c) => cellDistanceM(first, c));
  const best = bestSpacing(lattice, minSpacingM);
  const nextUpTo = best == null ? 0 : best + step * 0.4;
  const rings = ringsWithin(first, Math.max(minSpacingM, nextUpTo));
  for (const cell of cells) {
    if (mine.has(cell)) out.set(cell, "mine");
    else if (taken.has(cell)) out.set(cell, "taken");
    else {
      const d = nearestBambooM(cell, mine, taken, rings);
      if (d == null) continue;
      if (d < minSpacingM) out.set(cell, "tooClose");
      else if (d <= nextUpTo) out.set(cell, "next");
    }
  }
  return out;
}
