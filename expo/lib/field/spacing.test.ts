import { describe, expect, test } from "bun:test";
import { getResolution, gridDisk } from "h3-js";

import { bambooIndex, blockFor, cellAt, cellDistanceM, freeCellNear, geodeCellAt } from "./h3";
import { DEFAULT_MIN_SPACING_M, mergeGrid, PLANT_RES, myCells, rejectReason, spotBlock, validSpacing } from "./rules";
import type { FieldRecord, SharedGrid } from "./types";

const none = new Set<string>();
const places: [number, number][] = [[7.2, 125.4], [16.4, 120.6], [18.5, 121.9], [0.1, 30], [-6.2, 106.8], [-13.9, 33.8]];

describe("planting distance", () => {
  test("the default is 5.5 metres", () => {
    expect(DEFAULT_MIN_SPACING_M).toBe(5.5);
  });

  test("bamboo points sit on the resolution 15 grid", () => {
    expect(PLANT_RES).toBe(15);
    expect(getResolution(cellAt(7.2, 125.4))).toBe(15);
  });

  test("exactly the distance is allowed, anything under it is not", () => {
    expect(spotBlock({ mine: false, taken: false, nearestM: 5.5, minSpacingM: 5.5 })).toBeNull();
    expect(spotBlock({ mine: false, taken: false, nearestM: 5.49, minSpacingM: 5.5 })).toEqual({ reason: "tooClose", distanceM: 5.49 });
    expect(spotBlock({ mine: false, taken: false, nearestM: null, minSpacingM: 5.5 })).toBeNull();
  });

  test("no point closer than 5.5 m to a bamboo is ever allowed, whoever registered it", () => {
    for (const [lat, lng] of places) {
      const bamboo = cellAt(lat, lng);
      for (const index of [bambooIndex(new Set([bamboo]), none), bambooIndex(none, new Set([bamboo]))]) {
        let allowed = 0;
        for (const cell of gridDisk(bamboo, 12)) {
          const block = blockFor(cell, index, 5.5);
          if (cell === bamboo) expect(block?.reason).toBe(index.mine.size ? "mine" : "taken");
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

  test("everywhere, the closest allowed point is between 5.5 and 5.7 m from the bamboo", () => {
    for (const [lat, lng] of places) {
      const bamboo = cellAt(lat, lng);
      const index = bambooIndex(none, new Set([bamboo]));
      const allowed = gridDisk(bamboo, 12).filter((c) => !blockFor(c, index, 5.5)).map((c) => cellDistanceM(c, bamboo));
      const closest = Math.min(...allowed);
      expect(closest).toBeGreaterThanOrEqual(5.5);
      expect(closest).toBeLessThan(5.7);
    }
  });

  test("a bamboo registered on the older resolution 14 grid keeps its distance too", () => {
    const old = geodeCellAt(7.2, 125.4);
    const index = bambooIndex(none, new Set([old]));
    for (const cell of gridDisk(cellAt(7.2, 125.4), 12)) {
      if (cellDistanceM(cell, old) < 5.5) expect(blockFor(cell, index, 5.5)?.reason).toBe("tooClose");
      else expect(blockFor(cell, index, 5.5)).toBeNull();
    }
  });

  test("the distance follows what the server sets", () => {
    const bamboo = cellAt(7.2, 125.4);
    const index = bambooIndex(none, new Set([bamboo]));
    const at = (from: number, to: number) => gridDisk(bamboo, 14).find((c) => cellDistanceM(c, bamboo) > from && cellDistanceM(c, bamboo) < to) as string;
    expect(blockFor(at(2.5, 3.5), index, 5.5)?.reason).toBe("tooClose");
    expect(blockFor(at(2.5, 3.5), index, 2)).toBeNull();
    expect(blockFor(at(7, 9), index, 5.5)).toBeNull();
    expect(blockFor(at(7, 9), index, 10)?.reason).toBe("tooClose");
  });

  test("a tap just inside the circle moves to an allowed point; a tap well inside is refused where it is", () => {
    const bamboo = cellAt(7.2, 125.4);
    const index = bambooIndex(none, new Set([bamboo]));
    const disk = gridDisk(bamboo, 12);
    const edge = disk.find((c) => cellDistanceM(c, bamboo) > 4.8 && cellDistanceM(c, bamboo) < 5.4) as string;
    const moved = freeCellNear(edge, index, 5.5);
    expect(moved).not.toBe(edge);
    expect(blockFor(moved, index, 5.5)).toBeNull();
    expect(cellDistanceM(moved, edge)).toBeLessThan(2.1);
    const inside = disk.find((c) => cellDistanceM(c, bamboo) > 1.5 && cellDistanceM(c, bamboo) < 2.5) as string;
    expect(freeCellNear(inside, index, 5.5)).toBe(inside);
    const free = disk.find((c) => cellDistanceM(c, bamboo) > 7) as string;
    expect(freeCellNear(free, index, 5.5)).toBe(free);
  });

  test("bamboo is found by place, with its distance", () => {
    const a = cellAt(7.2, 125.4);
    const b = gridDisk(a, 40).find((c) => cellDistanceM(c, a) > 30) as string;
    const index = bambooIndex(new Set([a]), new Set([b]));
    expect(index.near(7.2, 125.4, 10).map((x) => x.cell)).toEqual([a]);
    expect(index.near(7.2, 125.4, 45).map((x) => x.cell).sort()).toEqual([a, b].sort());
    expect(index.near(7.2, 125.4, 10)[0]?.mine).toBe(true);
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
