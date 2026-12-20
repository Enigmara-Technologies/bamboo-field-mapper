import { describe, expect, test } from "bun:test";

import {
  clumpCount, DEFAULT_PAYMENT_MONTHS, estimateEarnings, farmerRecords, farmerStats, formatMoney, mergeGrid, myCells,
  needsWhoCheck, normaliseFarmerId, otherFarmersCells, temporaryFarmerId, waitingToSend, WHO_CHECK_AFTER_MS,
} from "./rules";
import type { FieldRecord, SharedGrid } from "./types";

let n = 0;
const rec = (farmerId: string | undefined, patch: Partial<FieldRecord> = {}): FieldRecord => ({
  id: `r${++n}`, farmerId, kind: "spot", cell: `8f685c2a33a0${String(n).padStart(3, "0")}`, resolution: 15, cellLat: 0, cellLng: 0,
  deviceLat: 0, deviceLng: 0, accuracyM: 3, altitudeM: null, createdAt: n, sync: "waiting", attempts: 0, ...patch,
});
const grid: SharedGrid = { cells: [], cursor: null, minSpacingM: 5.5, updatedAt: null };

describe("several farmers on one phone", () => {
  const juan = [rec("BST-1"), rec("BST-1", { sync: "sent" }), rec("BST-1", { kind: "photo" })];
  const maria = [rec("BST-2"), rec("BST-2")];
  const all = [...juan, ...maria];

  test("a farmer's records are only the ones made while they were signed in", () => {
    expect(farmerRecords(all, "BST-1")).toEqual(juan);
    expect(farmerRecords(all, "BST-2")).toEqual(maria);
    expect(farmerRecords(all, "")).toEqual([]);
  });

  test("signing out keeps the other farmer's records waiting to be sent under their own ID", () => {
    expect(waitingToSend(all).map((r) => r.farmerId)).toEqual(["BST-1", "BST-1", "BST-2", "BST-2"]);
  });

  test("another farmer's bamboo on the same phone is blocked, not counted as mine", () => {
    expect(myCells(farmerRecords(all, "BST-2"))).toEqual(new Set(maria.map((r) => r.cell)));
    expect(otherFarmersCells(all, "BST-2")).toEqual(new Set([juan[0].cell, juan[1].cell]));
  });

  test("Farmer IDs are stored without spaces and in capitals", () => {
    expect(normaliseFarmerId(" bst-12 34 ")).toBe("BST-1234");
  });

  test("a farmer without an ID gets a temporary one made on the phone", () => {
    expect(temporaryFarmerId()).toMatch(/^NEW-[0-9A-F]{8}$/);
    expect(temporaryFarmerId()).not.toBe(temporaryFarmerId());
  });

  test("the phone asks who holds it after six hours without activity", () => {
    expect(needsWhoCheck(1000, 1000 + WHO_CHECK_AFTER_MS - 1)).toBe(false);
    expect(needsWhoCheck(1000, 1000 + WHO_CHECK_AFTER_MS)).toBe(true);
    expect(needsWhoCheck(null, 10 ** 12)).toBe(false);
  });
});

describe("estimated earnings", () => {
  test("12 clumps at 7.8 pesos are 93.60 pesos a month", () => {
    expect(estimateEarnings(12, 7.8, 60)).toEqual({ monthly: 93.6, total: 5616 });
    expect(formatMoney(93.6, "PHP")).toBe("₱93.60");
    expect(formatMoney(5616, "PHP")).toBe("₱5,616.00");
    expect(formatMoney(12, "XYZ")).toBe("XYZ 12.00");
  });

  test("payments run for about five years", () => {
    expect(DEFAULT_PAYMENT_MONTHS).toBe(60);
  });

  test("clumps are the farmer's own bamboo spots, never photos, turned-down spots or other farmers' spots", () => {
    const records = [
      rec("BST-1"), rec("BST-1", { sync: "sent" }), rec("BST-1", { sync: "rejected" }), rec("BST-1", { kind: "photo" }),
      rec("BST-2"), rec(undefined),
    ];
    expect(clumpCount(records, "BST-1", null)).toBe(2);
    expect(clumpCount(records, "", null)).toBe(0);
  });

  test("the server's count includes spots that are no longer on this phone, plus what still waits here", () => {
    const records = [rec("BST-1"), rec("BST-1", { sync: "sent" })];
    expect(clumpCount(records, "BST-1", 40)).toBe(41);
    // A spot just confirmed here is never lost from the count while the server's figure is still the old one.
    expect(clumpCount(records, "BST-1", 0)).toBe(2);
  });

  test("the amount per clump comes from the server and is kept until it sends another", () => {
    const first = mergeGrid(grid, { monthlyRatePerClump: 7.8, currency: "PHP", paymentMonths: 60 }, 1);
    expect(first.ratePerClump).toBe(7.8);
    const second = mergeGrid(first, { cells: [] }, 2);
    expect(second.ratePerClump).toBe(7.8);
    expect(mergeGrid(second, { monthlyRatePerClump: 9 }, 3).ratePerClump).toBe(9);
  });

  test("a senseless amount, currency or period from the server is ignored", () => {
    const next = mergeGrid(grid, { monthlyRatePerClump: -1, currency: "pesos", paymentMonths: 0 }, 1);
    expect(next.ratePerClump).toBeNull();
    expect(next.currency).toBe("PHP");
    expect(next.paymentMonths).toBe(60);
  });

  test("what the server says about a farmer is read only when it is clear", () => {
    expect(farmerStats({ status: "active", clumps: { registered: 12, approved: 5 } }, 9)).toEqual({ status: "active", registered: 12, approved: 5, at: 9 });
    expect(farmerStats({ status: "unknown" }, 9)).toEqual({ status: "unknown", registered: 0, approved: 0, at: 9 });
    expect(farmerStats({ status: "whatever" }, 9)).toBeNull();
    expect(farmerStats(null, 9)).toBeNull();
  });
});
