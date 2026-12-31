import { describe, expect, test } from "bun:test";

import { cellAt, cellCentre, cellsAround, geodeCellAt } from "./h3";
import { FIX_MAX_AGE_MS, fixIsFresh, canRegister, deleteFlow, gpsQuality, offlineMapPlan, latLngAt, metresFrom, newId, sentRecords, waitingToSend } from "./rules";
import type { FieldRecord } from "./types";

const rec = (id: string, sync: "waiting" | "sent", createdAt: number): FieldRecord => ({
  id, kind: "spot", cell: "x", resolution: 14, cellLat: 0, cellLng: 0, deviceLat: 0, deviceLng: 0,
  accuracyM: 3, altitudeM: null, createdAt, sync, attempts: 0,
});

describe("deleting from the phone", () => {
  test("one confirmation never deletes", () => {
    const first = deleteFlow("closed", "ask");
    expect(first).toEqual({ step: "first", remove: false });
    expect(deleteFlow(first.step, "confirm")).toEqual({ step: "second", remove: false });
  });
  test("the second confirmation deletes", () => {
    expect(deleteFlow("second", "confirm")).toEqual({ step: "closed", remove: true });
  });
  test("cancelling at either step keeps the record", () => {
    expect(deleteFlow("first", "cancel").remove).toBe(false);
    expect(deleteFlow("second", "cancel").remove).toBe(false);
  });
});

describe("sending and clearing", () => {
  const all = [rec("b", "waiting", 2), rec("s", "sent", 1), rec("a", "waiting", 1)];
  test("oldest unsent record goes first", () => {
    expect(waitingToSend(all).map((r) => r.id)).toEqual(["a", "b"]);
  });
  test("clearing sent files never includes an unsent record", () => {
    expect(sentRecords(all).map((r) => r.id)).toEqual(["s"]);
  });
});

describe("Geode grid", () => {
  test("the drawn Geode grid is H3 resolution 14, planting points are resolution 15", () => {
    expect(geodeCellAt(13.0, 121.0).startsWith("8e")).toBe(true);
    const cell = cellAt(13.0, 121.0);
    expect(cell.length).toBe(15);
    expect(cell.startsWith("8f")).toBe(true);
  });
  test("a point 30 cm from a planting point is that point; 10 m away is not", () => {
    const cell = cellAt(13.0, 121.0);
    const c = cellCentre(cell);
    const near = latLngAt(c, 0.2, 0.2);
    const far = latLngAt(c, 10, 0);
    expect(cellAt(near.lat, near.lng)).toBe(cell);
    expect(cellAt(far.lat, far.lng)).not.toBe(cell);
  });
  test("neighbouring planting points are about 1 m apart", () => {
    const cell = cellAt(13.0, 121.0);
    const c = cellCentre(cell);
    const ring = cellsAround(cell, 1);
    expect(ring.length).toBe(7);
    for (const n of ring.filter((x) => x.cell !== cell)) {
      const p = cellCentre(n.cell);
      const d = metresFrom(c, p.lat, p.lng);
      const dist = Math.hypot(d.east, d.north);
      expect(dist).toBeGreaterThan(0.6);
      expect(dist).toBeLessThan(1.5);
    }
  });
});

describe("location confidence", () => {
  test("nothing is registered unless the position is accurate to 8 m or better", () => {
    expect(canRegister(8)).toBe(true);
    expect(canRegister(3)).toBe(true);
    expect(canRegister(8.1)).toBe(false);
    expect(canRegister(20)).toBe(false);
    expect(canRegister(null)).toBe(false);
  });
  test("confidence is too low exactly where registering is refused", () => {
    expect(gpsQuality(4)).toBe("good");
    expect(gpsQuality(8)).toBe("fair");
    expect(gpsQuality(8.1)).toBe("weak");
    expect(gpsQuality(null)).toBe("weak");
  });
});

describe("map saved for offline use", () => {
  test("the radius stays between 5 and 20 km", () => {
    expect(offlineMapPlan(13, 121, 3).radiusKm).toBe(5);
    expect(offlineMapPlan(13, 121, 50).radiusKm).toBe(20);
  });
  test("the saved square holds the whole circle", () => {
    const plan = offlineMapPlan(13, 121, 20);
    const north = metresFrom({ lat: 13, lng: 121 }, plan.ne.lat, plan.ne.lng);
    const south = metresFrom({ lat: 13, lng: 121 }, plan.sw.lat, plan.sw.lng);
    expect(north.north).toBeCloseTo(20000, 0);
    expect(north.east).toBeCloseTo(20000, 0);
    expect(south.north).toBeCloseTo(-20000, 0);
  });
  test("bigger areas are saved with less detail so the download stays reasonable", () => {
    const small = offlineMapPlan(13, 121, 5);
    const large = offlineMapPlan(13, 121, 20);
    expect(small.maxZoom).toBe(18);
    expect(large.maxZoom).toBeLessThan(small.maxZoom);
    for (const km of [5, 10, 15, 20]) expect(offlineMapPlan(13, 121, km).tiles).toBeLessThanOrEqual(8000);
  });
});

test("ids are unique UUIDs", () => {
  const ids = new Set(Array.from({ length: 500 }, () => newId()));
  expect(ids.size).toBe(500);
  expect([...ids][0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

describe("an old position", () => {
  test("counts as where the phone is for 15 seconds only", () => {
    expect(fixIsFresh(1000, 1000)).toBe(true);
    expect(fixIsFresh(1000, 1000 + FIX_MAX_AGE_MS)).toBe(true);
    expect(fixIsFresh(1000, 1001 + FIX_MAX_AGE_MS)).toBe(false);
    expect(fixIsFresh(2000, 1000)).toBe(false);
  });
});
