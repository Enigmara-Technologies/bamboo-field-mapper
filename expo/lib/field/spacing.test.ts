import { describe, expect, test } from "bun:test";
import { gridDisk } from "h3-js";

import { blockFor, cellAt, cellDistanceM, cellStates } from "./h3";
import { DEFAULT_MIN_SPACING_M, mergeGrid, myCells, rejectReason, spotBlock, validSpacing } from "./rules";
import type { FieldRecord, SharedGrid } from "./types";

const none = new Set<string>();
const places: [number, number][] = [[7.2, 125.4], [16.4, 120.6], [0.1, 30], [-6.2, 106.8]];

describe("planting distance", () => {
  test("the default is 5.5 metres", () => {
    expect(DEFAULT_MIN_SPACING_M).toBe(5.5);
  });

  test("exactly the distance is allowed, anything under it is not", () => {
    expect(spotBlock({ mine: false, taken: false, nearestM: 5.5, minSpacingM: 5.5 })).toBeNull();
    expect(spotBlock({ mine: false, taken: false, nearestM: 5.49, minSpacingM: 5.5 })).toEqual({ reason: "tooClose", distanceM: 5.49 });
    expect(spotBlock({ mine: false, taken: false, nearestM: null, minSpacingM: 5.5 })).toBeNull();
  });

  test("no cell closer than 5.5 m to a bamboo is ever allowed, whoever registered it", () => {
    for (const [lat, lng] of places) {
      const bamboo = cellAt(lat, lng);
      for (const [mine, taken] of [[new Set([bamboo]), none], [none, new Set([bamboo])]] as const) {
        let allowed = 0;
        for (const cell of gridDisk(bamboo, 8)) {
          const block = blockFor(cell, mine, taken, 5.5);
          if (cell === bamboo) expect(block?.reason).toBe(mine.size ? "mine" : "taken");
          else if (cellDistanceM(cell, bamboo) < 5.5) expect(block?.reason).toBe("tooClose");
          else {
            expect(block).toBeNull();
            allowed++;
          }
        }
        expect(allowed).toBeGreaterThan(0);
      }
    }
  });

  test("the distance follows what the server sets", () => {
    const bamboo = cellAt(7.2, 125.4);
    const neighbour = gridDisk(bamboo, 1).find((c) => c !== bamboo) as string;
    expect(blockFor(neighbour, none, new Set([bamboo]), 5.5)?.reason).toBe("tooClose");
    expect(blockFor(neighbour, none, new Set([bamboo]), 2)).toBeNull();
    const far = gridDisk(bamboo, 3).find((c) => cellDistanceM(c, bamboo) > 7 && cellDistanceM(c, bamboo) < 9) as string;
    expect(blockFor(far, none, new Set([bamboo]), 5.5)).toBeNull();
    expect(blockFor(far, none, new Set([bamboo]), 10)?.reason).toBe("tooClose");
  });

  test("the map points to the nearest allowed cells and never to a blocked one", () => {
    for (const [lat, lng] of places) {
      const bamboo = cellAt(lat, lng);
      const cells = gridDisk(bamboo, 8);
      const states = cellStates(cells, none, new Set([bamboo]), 5.5);
      const next = cells.filter((c) => states.get(c) === "next");
      expect(states.get(bamboo)).toBe("taken");
      expect(next.length).toBeGreaterThan(0);
      for (const c of next) {
        expect(cellDistanceM(c, bamboo)).toBeGreaterThanOrEqual(5.5);
        expect(cellDistanceM(c, bamboo)).toBeLessThan(7.2);
      }
      for (const c of cells) if (c !== bamboo && cellDistanceM(c, bamboo) < 5.5) expect(states.get(c)).toBe("tooClose");
    }
  });
});

describe("cells registered by other farmers", () => {
  const grid: SharedGrid = { cells: ["8e283082803ffff"], cursor: null, minSpacingM: 5.5, updatedAt: null };

  test("new cells are added, removed ones freed, and the bookmark kept", () => {
    const next = mergeGrid(grid, { cells: ["8e283082807ffff", "not a cell", 7], removed: ["8e283082803ffff"], cursor: "c2" }, 99);
    expect(next.cells).toEqual(["8e283082807ffff"]);
    expect(next.cursor).toBe("c2");
    expect(next.updatedAt).toBe(99);
  });

  test("a full list replaces the phone's list", () => {
    expect(mergeGrid(grid, { full: true, cells: ["8e283082807ffff"] }, 1).cells).toEqual(["8e283082807ffff"]);
  });

  test("an empty or broken answer loses nothing", () => {
    const next = mergeGrid(grid, { cells: "oops", minSpacingM: "6" }, 1);
    expect(next.cells).toEqual(grid.cells);
    expect(next.minSpacingM).toBe(5.5);
  });

  test("the planting distance comes from the server when it is sensible", () => {
    expect(mergeGrid(grid, { minSpacingM: 6 }, 1).minSpacingM).toBe(6);
    expect(mergeGrid(grid, { minSpacingM: 0 }, 1).minSpacingM).toBe(5.5);
    expect(mergeGrid(grid, { minSpacingM: Number.NaN }, 1).minSpacingM).toBe(5.5);
    expect(validSpacing(500)).toBe(false);
  });

  test("a spot the server turned down is no longer the farmer's bamboo", () => {
    const base = { kind: "spot", resolution: 14, cellLat: 0, cellLng: 0, deviceLat: 0, deviceLng: 0, accuracyM: 3, altitudeM: null, createdAt: 1, attempts: 0 } as const;
    const records: FieldRecord[] = [
      { ...base, id: "a", cell: "8e283082803ffff", sync: "waiting" },
      { ...base, id: "b", cell: "8e283082807ffff", sync: "rejected", rejectReason: "cell_taken" },
      { ...base, id: "c", cell: "8e28308280fffff", sync: "sent", kind: "photo" },
    ];
    expect([...myCells(records)]).toEqual(["8e283082803ffff"]);
    expect(rejectReason("cell_taken")).toBe("cell_taken");
    expect(rejectReason("too_close")).toBe("too_close");
    expect(rejectReason("server error")).toBeNull();
  });
});
