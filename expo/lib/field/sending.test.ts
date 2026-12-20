import { expect, test } from "bun:test";

import { connectionStep, groupFarmerId, normaliseFarmerId, sendPercent, validFarmerId } from "./rules";

test("a BST user ID is 8 capital letters and digits", () => {
  expect(validFarmerId("7K9N4M2B")).toBe(true);
  expect(validFarmerId("7K9N4M2")).toBe(false);
  expect(validFarmerId("7K9N4M2BX")).toBe(false);
  expect(validFarmerId("7k9n4m2b")).toBe(false);
  // Letters that are easy to misread are never part of an ID.
  expect(validFarmerId("7K9N4MUB")).toBe(false);
});

test("a typed ID is read the way people write it", () => {
  expect(normaliseFarmerId(" 7k9n-4m2b ")).toBe("7K9N4M2B");
  expect(normaliseFarmerId("O1I2L3AB")).toBe("011213AB");
  expect(groupFarmerId("7K9N4M2B")).toBe("7K9N 4M2B");
  expect(groupFarmerId("NEW-3F9A2C1B")).toBe("NEW-3F9A2C1B");
});

test("when internet comes back with records waiting, the phone asks before sending", () => {
  expect(connectionStep(false, false, true, 3)).toEqual({ agreed: false, ask: true });
  expect(connectionStep(null, false, true, 1)).toEqual({ agreed: false, ask: true });
});

test("with nothing waiting, later records go out by themselves", () => {
  expect(connectionStep(false, false, true, 0)).toEqual({ agreed: true, ask: false });
});

test("the phone asks once per connection, and losing the connection ends the agreement", () => {
  expect(connectionStep(true, false, true, 5)).toEqual({ agreed: false, ask: false });
  expect(connectionStep(true, true, true, 5)).toEqual({ agreed: true, ask: false });
  expect(connectionStep(true, true, false, 5)).toEqual({ agreed: false, ask: false });
});

test("progress counts confirmed records and the part of the one going up", () => {
  expect(sendPercent(0, 14, 0)).toBe(0);
  expect(sendPercent(5, 14, 0)).toBe(35);
  expect(sendPercent(5, 14, 0.5)).toBe(39);
  expect(sendPercent(14, 14, 1)).toBe(100);
  expect(sendPercent(0, 0, 0)).toBe(100);
});
