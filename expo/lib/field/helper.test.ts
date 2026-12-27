import { describe, expect, test } from "bun:test";

import { dashboardEstimate, estimate, estimateNotes, eventCodes, expiryFor, newCodeBody, parseDashboard, personalCode, personNeed, sortPeople, sumFacilitators, type Dashboard, type Person } from "./helper";

const person = (name: string, patch: Partial<Person> = {}): Person => ({
  id: name.toUpperCase().padEnd(8, "2").slice(0, 8), name, since: null, code: "K7M2QX", event: null, withdrawn: false,
  plots: 1, areaM2: 12000, registered: 300, approved: 250, pending: 50, rejected: 0, earned: 0, ...patch,
});
const board = (patch: Record<string, unknown> = {}) => ({
  ok: true, id: "565THS4G", name: "Maria Santos", role: "facilitator", eligible: true,
  rates: { direct: 0.8, supervision: 0.2 }, currency: "PHP", paymentMonths: 60,
  codes: [
    { code: "E7M2QX", kind: "event", label: "Assembly", place: "Calapan", expiresAt: null, maxUses: 500, uses: 3, createdAt: "x", active: false },
    { code: "K7M2QX", kind: "personal", label: null, place: null, expiresAt: null, maxUses: null, uses: 41, createdAt: "x", active: true },
    { code: "F7M2QX", kind: "event", label: "Fiesta", place: null, expiresAt: null, maxUses: null, uses: 0, createdAt: "x", active: true },
  ],
  direct: { people: 41, peopleWithLand: 30, plots: 35, areaM2: 412000, clumps: { registered: 9000, approved: 7200, pending: 1800, rejected: 40 }, earned: 12.5 },
  people: [{ id: "3V9F99J1", name: "Juan Dela Cruz", since: "2026-12-01", code: "K7M2QX", event: null, withdrawn: false, plots: 1, areaM2: 12000, registered: 300, approved: 250, pending: 50, rejected: 0, earned: 4 }],
  commission: { direct: { accrued: 10, paid: 5 }, supervision: { accrued: 2, paid: 1 }, accrued: 12, paid: 6, total: 18, thisMonth: 3 },
  facilitators: null, ...patch,
});

describe("what a signed-in helper sees", () => {
  test("the figures are the back office's own", () => {
    const d = parseDashboard(board()) as Dashboard;
    expect(d.direct.people).toBe(41);
    expect(d.direct.clumps).toEqual({ registered: 9000, approved: 7200, pending: 1800, rejected: 40 });
    expect(d.commission).toEqual({ direct: { accrued: 10, paid: 5 }, supervision: { accrued: 2, paid: 1 }, accrued: 12, paid: 6, total: 18, thisMonth: 3 });
    expect(d.people[0].earned).toBe(4);
  });

  test("no amount is made up when the back office sends none", () => {
    const d = parseDashboard(board({ rates: null, commission: null, paymentMonths: null })) as Dashboard;
    expect(d.rates).toEqual({ direct: null, supervision: null });
    expect(d.paymentMonths).toBeNull();
    expect(d.commission.total).toBe(0);
  });

  test("an account that is no Facilitator or Ambassador gets no pages", () => {
    expect(parseDashboard({ ok: false, reason: "not_helper" })).toBe("not_helper");
    expect(parseDashboard(board({ role: "farmer" }))).toBeNull();
    expect(parseDashboard(null)).toBeNull();
  });

  test("only an Ambassador gets the Facilitator breakdown", () => {
    const sub = { id: "AAAA2222", name: "Ben", place: "Roxas", status: "active", eligible: true, totals: board().direct, people: [], supervisionEarned: 7 };
    expect((parseDashboard(board({ facilitators: [sub] })) as Dashboard).facilitators).toBeNull();
    const amb = parseDashboard(board({ role: "ambassador", facilitators: [sub, { ...sub, id: "BBBB2222", supervisionEarned: 3 }] })) as Dashboard;
    expect(amb.facilitators).toHaveLength(2);
    const sum = sumFacilitators(amb.facilitators!);
    expect(sum.totals.people).toBe(82);
    expect(sum.totals.clumps.approved).toBe(14400);
    expect(sum.supervisionEarned).toBe(10);
  });

  test("people with clumps not accepted come first, then people without land", () => {
    const sorted = sortPeople([person("Fine"), person("Empty", { plots: 0, registered: 0, approved: 0, pending: 0 }), person("Refused", { rejected: 2 }), person("Also fine")]);
    expect(sorted.map((p) => p.name)).toEqual(["Refused", "Empty", "Also fine", "Fine"]);
    expect(personNeed(sorted[0])).toBe("rejected");
    expect(personNeed(sorted[1])).toBe("noLand");
    expect(personNeed(sorted[2])).toBeNull();
  });

  test("the personal code is the open one; event codes list open ones first", () => {
    const d = parseDashboard(board()) as Dashboard;
    expect(personalCode(d.codes)?.code).toBe("K7M2QX");
    expect(eventCodes(d.codes).map((c) => c.code)).toEqual(["F7M2QX", "E7M2QX"]);
  });
});

describe("making an event code", () => {
  const now = new Date(2027, 0, 14, 10, 0, 0);

  test("the label needs 2 to 80 characters", () => {
    expect(newCodeBody({ label: "A", place: "", days: null, maxUses: "" }, now)).toEqual({ problem: "label" });
    expect(newCodeBody({ label: "x".repeat(81), place: "", days: null, maxUses: "" }, now)).toEqual({ problem: "label" });
  });

  test("place, end and limit may be left empty", () => {
    expect(newCodeBody({ label: " Community assembly 14 Jan ", place: "", days: null, maxUses: "" }, now))
      .toEqual({ body: { _label: "Community assembly 14 Jan", _place: null, _expires_at: null, _max_uses: null } });
  });

  test("a limit is a whole number of at least 1", () => {
    expect(newCodeBody({ label: "Assembly", place: "Calapan", days: null, maxUses: "500" }, now)).toEqual({ body: { _label: "Assembly", _place: "Calapan", _expires_at: null, _max_uses: 500 } });
    expect(newCodeBody({ label: "Assembly", place: "", days: null, maxUses: "0" }, now)).toEqual({ problem: "maxUses" });
    expect(newCodeBody({ label: "Assembly", place: "", days: null, maxUses: "many" }, now)).toEqual({ problem: "maxUses" });
  });

  test("a code for one day ends at the end of today", () => {
    expect(new Date(expiryFor(1, now)!).getTime()).toBe(new Date(2027, 0, 14, 23, 59, 59).getTime());
    expect(new Date(expiryFor(7, now)!).getTime()).toBe(new Date(2027, 0, 20, 23, 59, 59).getTime());
    expect(expiryFor(null, now)).toBeNull();
  });
});

describe("the estimate a helper sees", () => {
  const totals = (registered: number, approved: number) => ({ people: 2, peopleWithLand: 2, plots: 2, areaM2: 1000, clumps: { registered, approved, pending: registered - approved, rejected: 0 }, earned: 0 });
  const fac = (id: string, registered: number, approved: number) => ({ id, name: id, place: null, eligible: true, totals: totals(registered, approved), people: [], supervisionEarned: 0 });

  test("204 registered clumps at 0.80 are 163.20 a month, approved or not", () => {
    const e = estimate({ registered: 204, approved: 200, pending: 4 }, 0.8, 60)!;
    expect(e.monthly).toBe(163.2);
    expect(e.total).toBe(9792);
    expect(estimate({ registered: 204, approved: 0, pending: 204 }, 0.8, 60)!.monthly).toBe(163.2);
  });
  test("no rate from the back office means no estimate, and no period means no total", () => {
    expect(estimate({ registered: 204, approved: 200, pending: 4 }, null, 60)).toBeNull();
    expect(estimate({ registered: 204, approved: 200, pending: 4 }, 0.8, null)!.total).toBeNull();
  });
  test("a Facilitator's estimate is their own farmers only", () => {
    const d = parseDashboard(board({ direct: totals(204, 200), facilitators: [fac("AAAA2222", 1000, 0)] })) as Dashboard;
    const e = dashboardEstimate(d)!;
    expect(e.supervision).toBeNull();
    expect(e.monthly).toBe(163.2);
  });
  test("an Ambassador gets 0.80 on their own farmers and 0.20 on every clump of their Facilitators' farmers", () => {
    const d = parseDashboard(board({ role: "ambassador", direct: totals(204, 200), facilitators: [fac("AAAA2222", 1000, 400), fac("BBBB2222", 500, 500)] })) as Dashboard;
    const e = dashboardEstimate(d)!;
    expect(e.direct.monthly).toBe(163.2);
    expect(e.supervision!.clumps).toBe(1500);
    expect(e.supervision!.monthly).toBe(300);
    expect(e.monthly).toBe(463.2);
    expect(e.total).toBe(27792);
    expect(e.pending).toBe(604);
    expect(e.approved).toBe(1100);
  });
  test("the admin's rate is used, whatever it is", () => {
    const d = parseDashboard(board({ rates: { direct: 1.25, supervision: 0.2 }, direct: totals(204, 204) })) as Dashboard;
    expect(dashboardEstimate(d)!.monthly).toBe(255);
  });
  test("waiting clumps bring the approval note, approved ones the paid-with-the-farmer note", () => {
    expect(estimateNotes({ approved: 0, pending: 4 })).toEqual({ pending: true, approved: false });
    expect(estimateNotes({ approved: 200, pending: 0 })).toEqual({ pending: false, approved: true });
    expect(estimateNotes({ approved: 200, pending: 4 })).toEqual({ pending: true, approved: true });
  });
});
