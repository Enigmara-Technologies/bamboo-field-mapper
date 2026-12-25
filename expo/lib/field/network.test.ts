import { describe, expect, test } from "bun:test";

import { farmerLink, farmerNeed, findHelpers, helperProblem, linkAnswer, needsHelper, networkEarnings, parseNetwork, sortNetwork } from "./network";
import { helperList, mergeGrid } from "./rules";
import type { SharedGrid } from "./types";

const net = (patch: Record<string, unknown> = {}) => ({
  ok: true, role: "facilitator", rates: { direct: 0.8, supervision: 0.2 }, currency: "PHP", paymentMonths: 60,
  direct: { farmers: 12, farmersWithClumps: 10, clumps: { registered: 3450, approved: 3000, pending: 400, rejected: 50 } },
  supervised: null, farmers: [], ...patch,
});

describe("facilitator and ambassador pay", () => {
  test("a facilitator gets 0.80 a month for each clump of the farmers they signed up", () => {
    const n = parseNetwork(net({ direct: { farmers: 12, farmersWithClumps: 12, clumps: { registered: 3450, approved: 3450 } } }), 1)!;
    expect(networkEarnings(n).approved).toBe(2760);
  });

  test("10,000 clumps bring 8,000 a month, 480,000 over the 60 months", () => {
    const n = parseNetwork(net({ direct: { farmers: 35, farmersWithClumps: 35, clumps: { registered: 10000, approved: 0 } } }), 1)!;
    expect(networkEarnings(n)).toEqual({ possible: 8000, approved: 0, possibleTotal: 480000 });
  });

  test("farmers with no clumps bring nothing", () => {
    const n = parseNetwork(net({ direct: { farmers: 500, farmersWithClumps: 0, clumps: { registered: 0, approved: 0 } } }), 1)!;
    expect(networkEarnings(n)).toEqual({ possible: 0, approved: 0, possibleTotal: 0 });
  });

  test("an ambassador gets 0.20 for the clumps under their facilitators and 0.80 for their own farmers", () => {
    const n = parseNetwork(net({
      role: "ambassador",
      direct: { farmers: 5, farmersWithClumps: 5, clumps: { registered: 1000, approved: 1000 } },
      supervised: { facilitators: 20, farmers: 400, clumps: { registered: 150000, approved: 150000 } },
    }), 1)!;
    expect(networkEarnings(n).approved).toBe(30000 + 800);
  });

  test("a facilitator is never credited with supervision, whatever the answer holds", () => {
    const n = parseNetwork(net({ supervised: { facilitators: 3, farmers: 9, clumps: { registered: 9000, approved: 9000 } } }), 1)!;
    expect(n.supervised).toBeNull();
  });

  test("the amounts come from the server when it sends them", () => {
    const n = parseNetwork(net({ rates: { direct: 1, supervision: 0.25 }, direct: { farmers: 1, farmersWithClumps: 1, clumps: { registered: 100, approved: 100 } } }), 1)!;
    expect(networkEarnings(n).approved).toBe(100);
  });

  test("an answer for someone who is not a facilitator or ambassador is no network", () => {
    expect(parseNetwork(net({ role: "farmer" }), 1)).toBeNull();
    expect(parseNetwork({ ok: false }, 1)).toBeNull();
  });
});

describe("who helped the farmer sign up", () => {
  test("the helper's ID must be a BST ID and not the farmer's own", () => {
    expect(helperProblem("7k9n-4m2b", "AAAA2222")).toBeNull();
    expect(helperProblem("7K9N", "AAAA2222")).toBe("invalid");
    expect(helperProblem("aaaa 2222", "AAAA2222")).toBe("self");
  });

  test("the link counts only when the server confirms it for this farmer", () => {
    expect(linkAnswer({ ok: true, farmerId: "AAAA2222", facilitator: { id: "7K9N4M2B", name: "Ana" } }, "AAAA2222")).toEqual({ helper: { id: "7K9N4M2B", name: "Ana" } });
    expect(linkAnswer({ ok: true, farmerId: "BBBB3333", facilitator: { id: "7K9N4M2B", name: "Ana" } }, "AAAA2222")).toBeNull();
    expect(linkAnswer({ ok: true, farmerId: "AAAA2222" }, "AAAA2222")).toBeNull();
  });

  test("the server's link replaces the phone's; saying nothing leaves it alone", () => {
    expect(farmerLink({ status: "active", role: "facilitator" })).toEqual({ role: "facilitator" });
    expect(farmerLink({ status: "active", facilitator: null })).toEqual({ role: "farmer", helper: null });
    expect(farmerLink({ facilitator: { id: "7K9N4M2B", name: "Ana" } })?.helper).toEqual({ id: "7K9N4M2B", name: "Ana" });
  });

  const list = helperList([
    { id: "7K9N4M2B", name: "Ana Reyes", place: "Sablayan", role: "facilitator" },
    { id: "AAAA2222", name: "Ben Cruz", role: "ambassador" },
    { id: "bad", name: "Nobody" },
    { id: "7K9N4M2B", name: "Twice" },
  ])!;

  test("the list keeps only people with a proper ID, once each", () => {
    expect(list.map((h) => h.name)).toEqual(["Ana Reyes", "Ben Cruz"]);
  });

  test("search finds by name, place or ID and never offers the farmer themself", () => {
    expect(findHelpers(list, "sabla").map((h) => h.id)).toEqual(["7K9N4M2B"]);
    expect(findHelpers(list, "7k9").map((h) => h.id)).toEqual(["7K9N4M2B"]);
    expect(findHelpers(list, "", "AAAA2222").map((h) => h.id)).toEqual(["7K9N4M2B"]);
  });

  test("every farmer must name a helper; facilitators and ambassadors are not asked", () => {
    expect(needsHelper({ id: "CCCC3333" }, list)).toBe(true);
    expect(needsHelper({ id: "CCCC3333", helper: null }, list)).toBe(true);
    expect(needsHelper({ id: "CCCC3333", helper: { id: "7K9N4M2B", name: "Ana" } }, list)).toBe(false);
    expect(needsHelper({ id: "7K9N4M2B" }, list)).toBe(false);
    expect(needsHelper({ id: "DDDD4444", role: "ambassador" }, [])).toBe(false);
  });

  test("the list stays on the phone when an answer brings none", () => {
    const grid: SharedGrid = { cells: [], cursor: null, minSpacingM: 5.5, updatedAt: null, helpers: list };
    expect(mergeGrid(grid, {}, 1).helpers).toEqual(list);
    expect(mergeGrid(grid, { facilitators: [] }, 1).helpers).toEqual([]);
  });
});

describe("farmers who need a visit", () => {
  const f = (name: string, registered: number, pending = 0, rejected = 0) => ({ id: name, name, registered, approved: registered - pending - rejected, pending, rejected });
  test("not accepted first, then no clumps, then waiting for the check, then the rest", () => {
    const sorted = sortNetwork([f("Fine", 10), f("Waiting", 10, 4), f("Empty", 0), f("Refused", 10, 0, 2)]);
    expect(sorted.map((x) => x.name)).toEqual(["Refused", "Empty", "Waiting", "Fine"]);
    expect(sorted.map(farmerNeed)).toEqual(["rejected", "none", "pending", null]);
  });
});
