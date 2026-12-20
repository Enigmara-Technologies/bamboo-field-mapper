import type * as H3 from "h3-js";

import { GEODE_RES } from "./rules";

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
