import { describe, expect, test } from "bun:test";

import { cellAt, cellCentre, cellsAround } from "./h3";
import { deleteFlow, gpsQuality, latLngAt, metresFrom, newId, sentRecords, waitingToSend } from "./rules";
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
  test("cells are H3 resolution 14", () => {
    const cell = cellAt(13.0, 121.0);
    expect(cell.length).toBe(15);
    expect(cell.startsWith("8e")).toBe(true);
  });
  test("a point 1 m from a cell centre is in that cell; 10 m away is not", () => {
    const cell = cellAt(13.0, 121.0);
    const c = cellCentre(cell);
    const near = latLngAt(c, 0.5, 0.5);
    const far = latLngAt(c, 10, 0);
    expect(cellAt(near.lat, near.lng)).toBe(cell);
    expect(cellAt(far.lat, far.lng)).not.toBe(cell);
  });
  test("neighbouring cells are about 2 to 3 m apart", () => {
    const cell = cellAt(13.0, 121.0);
    const c = cellCentre(cell);
    const ring = cellsAround(cell, 1);
    expect(ring.length).toBe(7);
    for (const n of ring.filter((x) => x.cell !== cell)) {
      const p = cellCentre(n.cell);
      const d = metresFrom(c, p.lat, p.lng);
      const dist = Math.hypot(d.east, d.north);
      expect(dist).toBeGreaterThan(1.5);
      expect(dist).toBeLessThan(4);
    }
  });
});

test("GPS within 5 m is good, beyond 12 m is weak", () => {
  expect(gpsQuality(5)).toBe("good");
  expect(gpsQuality(8)).toBe("fair");
  expect(gpsQuality(20)).toBe("weak");
  expect(gpsQuality(null)).toBe("weak");
});

test("ids are unique UUIDs", () => {
  const ids = new Set(Array.from({ length: 500 }, () => newId()));
  expect(ids.size).toBe(500);
  expect([...ids][0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
