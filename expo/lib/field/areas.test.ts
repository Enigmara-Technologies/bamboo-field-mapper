import { describe, expect, test } from "bun:test";

import { areaM2, crossesItself, formatHa, fromLocal, hitOutline, livePlots, nextPlotNumber, outlineProblem, plotAfterSend, plotAnswer, plotClumps, type LatLng } from "./areas";
import { bambooIndex, cellAt, cellDistanceM, fillArea } from "./h3";
import { clumpCount } from "./rules";
import type { AreaRecord } from "./types";

const home = { lat: 7.9, lng: 125.1 };
const rect = (o: LatLng, w: number, h: number): LatLng[] => [fromLocal(o, 0, 0), fromLocal(o, w, 0), fromLocal(o, w, h), fromLocal(o, 0, h)];
const plot = (over: Partial<AreaRecord>): AreaRecord => ({
  id: "a", farmerId: "7K9N4M2B", number: 1, boundary: [], areaM2: 0, spacingM: 5.5, cells: [], skipped: 0,
  deviceLat: 0, deviceLng: 0, accuracyM: 3, createdAt: 1, updatedAt: 1, revision: 1, sync: "waiting", attempts: 0, ...over,
});
const empty = bambooIndex(new Set(), new Set());

function closestPair(cells: string[]): number {
  let least = Infinity;
  for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) least = Math.min(least, cellDistanceM(cells[i], cells[j]));
  return least;
}

describe("outline", () => {
  test("a 100 m by 200 m outline is 2 hectares", () => {
    expect(areaM2(rect(home, 100, 200))).toBeCloseTo(20000, -1);
    expect(formatHa(20000)).toBe("2.00");
  });
  test("an outline whose sides cross is refused", () => {
    const [a, b, c, d] = rect(home, 100, 100);
    expect(crossesItself([a, b, c, d])).toBe(false);
    expect(crossesItself([a, c, b, d])).toBe(true);
    expect(outlineProblem([a, c, b, d])).toBe("crosses");
  });
  test("fewer than three corners is not a plot, and more than 100 hectares is too big", () => {
    expect(outlineProblem(rect(home, 100, 100).slice(0, 2))).toBe("tooFew");
    expect(outlineProblem(rect(home, 1000, 1000))).toBeNull();
    expect(outlineProblem(rect(home, 1010, 1000))).toBe("tooBig");
  });
  test("a tap picks the corner under it, then the middle of a side", () => {
    const r = rect(home, 100, 100);
    expect(hitOutline(r, fromLocal(home, 98, 2), 5)).toEqual({ kind: "corner", index: 1 });
    expect(hitOutline(r, fromLocal(home, 50, 1), 5)).toEqual({ kind: "side", index: 0 });
    expect(hitOutline(r, fromLocal(home, 50, 50), 5)).toBeNull();
  });
});

describe("filling a plot with bamboo", () => {
  const spacing = 5.5;
  const outline = rect(home, 100, 100);
  const filled = fillArea(outline, spacing, empty);

  test("no two clumps are closer than the planting distance", () => {
    expect(closestPair(filled.cells)).toBeGreaterThanOrEqual(spacing);
  });
  test("a hectare holds close to as many clumps as the distance allows, never more", () => {
    const most = 10000 / ((spacing * spacing * Math.sqrt(3)) / 2);
    expect(filled.cells.length).toBeLessThanOrEqual(most * 1.03);
    expect(filled.cells.length).toBeGreaterThan(most * 0.85);
  });
  test("a larger distance from the back office gives fewer clumps, still never closer", () => {
    const wide = fillArea(outline, 7, empty);
    expect(wide.cells.length).toBeLessThan(filled.cells.length);
    expect(closestPair(wide.cells)).toBeGreaterThanOrEqual(7);
  });
  test("places where bamboo is already registered, or too close to it, are left out", () => {
    const theirs = cellAt(fromLocal(home, 50, 50).lat, fromLocal(home, 50, 50).lng);
    const around = fillArea(outline, spacing, bambooIndex(new Set(), new Set([theirs])));
    expect(around.cells).not.toContain(theirs);
    for (const c of around.cells) expect(cellDistanceM(c, theirs)).toBeGreaterThanOrEqual(spacing);
    expect(around.skipped).toBeGreaterThan(0);
    expect(around.cells.length).toBeLessThan(filled.cells.length);
  });
  test("two plots side by side keep the distance across their shared side", () => {
    const next = rect(fromLocal(home, 100, 0), 100, 100);
    const second = fillArea(next, spacing, bambooIndex(new Set(filled.cells), new Set()));
    expect(closestPair([...filled.cells, ...second.cells])).toBeGreaterThanOrEqual(spacing);
    expect(second.cells.length).toBeGreaterThan(filled.cells.length * 0.95);
  });
  test("the same outline always gives the same clumps", () => {
    expect(fillArea(outline, spacing, empty).cells).toEqual(filled.cells);
  });
});

describe("plots of a farmer", () => {
  test("the app numbers plots itself: one more than the farmer's highest", () => {
    const areas = [plot({ id: "a", number: 1 }), plot({ id: "b", number: 4 }), plot({ id: "c", number: 9, farmerId: "AAAA2222" })];
    expect(nextPlotNumber(areas, "7K9N4M2B")).toBe(5);
    expect(nextPlotNumber(areas, "BBBB3333")).toBe(1);
  });
  test("a farmer sees only their own plots, without the deleted ones", () => {
    const areas = [plot({ id: "b", number: 2 }), plot({ id: "a", number: 1 }), plot({ id: "d", number: 3, deleted: true }), plot({ id: "c", farmerId: "AAAA2222" })];
    expect(livePlots(areas, "7K9N4M2B").map((a) => a.id)).toEqual(["a", "b"]);
  });
  test("clumps in plots count towards the estimate", () => {
    const cells = (n: number) => Array.from({ length: n }, (_, i) => `c${i}`);
    const areas = [
      plot({ id: "a", cells: cells(400), sync: "sent", sentCells: 400 }),
      plot({ id: "b", cells: cells(250) }),
      plot({ id: "c", cells: cells(120), sentCells: 100 }),
      plot({ id: "d", cells: cells(60), sentCells: 60, deleted: true }),
    ];
    expect(plotClumps(areas, "7K9N4M2B")).toEqual({ sent: 500, waiting: 270, gone: 60 });
    // The server still counts the deleted plot's 60 until it has been told.
    expect(clumpCount([], "7K9N4M2B", 560, areas)).toBe(770);
    expect(clumpCount([], "7K9N4M2B", null, areas)).toBe(770);
  });
  test("only the server's answer for this plot and this version counts", () => {
    expect(plotAnswer({ ok: true, id: "a", revision: 2, refused: ["x", 3] }, { id: "a", revision: 2 })).toEqual({ refused: ["x"] });
    expect(plotAnswer({ ok: true, id: "a", revision: 1 }, { id: "a", revision: 2 })).toBeNull();
    expect(plotAnswer({ ok: true, id: "b", revision: 2 }, { id: "a", revision: 2 })).toBeNull();
    expect(plotAnswer({ id: "a", revision: 2 }, { id: "a", revision: 2 })).toBeNull();
  });
});

describe("a plot after the server confirmed it", () => {
  test("deleted on the phone while it went up: the server must be told to remove it", () => {
    expect(plotAfterSend({ revision: 1 }, undefined)).toBe("takeBack");
  });
  test("a confirmed delete of a plot already gone needs nothing more", () => {
    expect(plotAfterSend({ revision: 2, deleted: true }, undefined)).toBe("nothing");
  });
  test("changed while it went up: the newer version still waits", () => {
    expect(plotAfterSend({ revision: 1 }, { revision: 2 })).toBe("nothing");
  });
  test("unchanged: marked as sent, or taken off the phone when it was a delete", () => {
    expect(plotAfterSend({ revision: 3 }, { revision: 3 })).toBe("mark");
    expect(plotAfterSend({ revision: 3, deleted: true }, { revision: 3 })).toBe("drop");
  });
});
