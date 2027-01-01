import { describe, expect, test } from "bun:test";

import {
  addEvents, addPage, dayRange, daysOk, emptyPage, eventTitle, farmersQuery, filterCount, formatPercent, formatWhen, isAdminAlert, isAdminAnswer, landRate,
  leavePlan, mayShowAlert, membersQuery, network, oldestId, overviewQuery, parseActivity, parseFarmer, parseFarmers, parseMembers, parseOverview, parsePush,
  prefsChange, refusal, statusKey, tenureKey, testOutcome, tokenPlan, typeKey, activityQuery,
  type FarmerRow, type Overview, type Prefs,
} from "./admin";
import { formatHa } from "./areas";
import { homeTiles } from "./release";

const c = (registered: number, approved = 0, pending = 0, rejected = 0) => ({ registered, approved, pending, rejected });
const helper = (id: string, role: string, patch: Record<string, unknown> = {}) => ({
  id, name: `Name ${id}`, role, status: "active", place: null, ambassadorId: null, activeCodes: 1, farmers: 0, farmersInPeriod: 0, farmersWithLand: 0,
  plots: 0, areaM2: 0, clumps: c(0), lastRegistrationAt: null, lastActivityAt: null, inactive: false, ...patch,
});
const overview = (patch: Record<string, unknown> = {}) => ({
  ok: true, generatedAt: "2027-01-08T06:05:00Z", inactiveDays: 14, waitingDays: 7,
  totals: { ambassadors: 2, facilitators: 3, farmers: 40, farmersWithLand: 10, farmersWithoutHelper: 4, plots: 12, areaM2: 125000, clumps: c(3000, 2000, 900, 100), temporaryIds: 2, inactiveHelpers: 1 },
  recent: { today: { registrations: 1, plots: 2, clumps: 300 }, days7: { registrations: 5, plots: 6, clumps: 700 }, days30: { registrations: 9, plots: 10, clumps: 1100 } },
  period: null, waiting: { clumps: 900, clumpsOverdue: 200, plots: 3, plotsOverdue: 1 },
  helpers: [
    helper("AMB11111", "ambassador", { farmers: 5, farmersWithLand: 2, plots: 2, areaM2: 20000, clumps: c(500, 300, 200) }),
    helper("FAC11111", "facilitator", { ambassadorId: "AMB11111", farmers: 10, farmersWithLand: 4, plots: 4, areaM2: 40000, clumps: c(1000, 800, 150, 50) }),
    helper("FAC22222", "facilitator", { ambassadorId: "AMB11111", farmers: 7, farmersWithLand: 1, plots: 1, areaM2: 5000, clumps: c(100, 0, 100), inactive: true }),
    helper("AMB22222", "ambassador"),
    helper("FAC33333", "facilitator", { ambassadorId: null, farmers: 3, clumps: c(40) }),
    helper("FAC44444", "facilitator", { ambassadorId: "GONE9999", farmers: 2 }),
  ],
  ...patch,
});

describe("reading the back office's figures", () => {
  test("the figures are the back office's own", () => {
    const o = parseOverview(overview()) as Overview;
    expect(o.totals.farmers).toBe(40);
    expect(o.totals.clumps).toEqual(c(3000, 2000, 900, 100));
    expect(o.recent.days7).toEqual({ registrations: 5, plots: 6, clumps: 700 });
    expect(o.waiting).toEqual({ clumps: 900, clumpsOverdue: 200, plots: 3, plotsOverdue: 1 });
    expect(o.period).toBeNull();
    expect(o.helpers).toHaveLength(6);
  });
  test("a chosen period is a summary of its own", () => {
    const o = parseOverview(overview({ period: { from: "2027-01-01T16:00:00Z", to: null, registrations: 3, plots: 1, clumps: 50 } })) as Overview;
    expect(o.period).toEqual({ from: "2027-01-01T16:00:00Z", to: null, registrations: 3, plots: 1, clumps: 50 });
  });
  test("an answer that is not the figures is not shown as figures", () => {
    expect(parseOverview({ ok: false, reason: "not_admin" })).toBeNull();
    expect(parseOverview({ ok: true })).toBeNull();
    expect(parseOverview(null)).toBeNull();
    expect(parseOverview("<html>")).toBeNull();
  });
  test("a helper listed twice is counted once, and unknown roles are left out", () => {
    const o = parseOverview(overview({ helpers: [helper("AMB11111", "ambassador"), helper("AMB11111", "ambassador"), helper("X", "admin")] })) as Overview;
    expect(o.helpers.map((h) => h.id)).toEqual(["AMB11111"]);
  });
});

describe("Ambassadors, their Facilitators and their farmers", () => {
  const net = network((parseOverview(overview()) as Overview).helpers);
  test("a whole team is the Ambassador's own figures plus their Facilitators', each once", () => {
    const team = net.teams.find((t) => t.ambassador.id === "AMB11111")!;
    expect(team.facilitators.map((f) => f.id)).toEqual(["FAC11111", "FAC22222"]);
    expect(team.total.farmers).toBe(22);
    expect(team.total.farmersWithLand).toBe(7);
    expect(team.total.plots).toBe(7);
    expect(team.total.areaM2).toBe(65000);
    expect(team.total.clumps).toEqual(c(1600, 1100, 450, 50));
  });
  test("an Ambassador without Facilitators still has a team of their own", () => {
    const team = net.teams.find((t) => t.ambassador.id === "AMB22222")!;
    expect(team.facilitators).toEqual([]);
    expect(team.total.farmers).toBe(0);
  });
  test("Facilitators without an Ambassador, or with one that is missing, are never hidden", () => {
    expect(net.unsupervised.map((f) => f.id)).toEqual(["FAC33333", "FAC44444"]);
  });
  test("no Facilitator is in two places", () => {
    const placed = [...net.teams.flatMap((t) => t.facilitators), ...net.unsupervised].map((f) => f.id);
    expect(placed.sort()).toEqual(["FAC11111", "FAC22222", "FAC33333", "FAC44444"]);
  });
});

describe("rates, hectares and dates", () => {
  test("farmers with land over all farmers, 0 when there are none", () => {
    expect(landRate(40, 10)).toBe(0.25);
    expect(landRate(0, 0)).toBe(0);
    expect(landRate(0, 5)).toBe(0);
    expect(formatPercent(0.25)).toBe("25%");
  });
  test("square metres are divided by 10,000", () => {
    expect(formatHa(125000)).toBe("12.50");
    expect(formatHa(10000)).toBe("1.00");
  });
  test("chosen days are whole Philippine days: from midnight, up to midnight after the last day", () => {
    expect(dayRange({ from: "2027-01-08", to: "2027-01-08" })).toEqual({ from: "2027-01-07T16:00:00.000Z", to: "2027-01-08T16:00:00.000Z" });
    expect(dayRange({ from: "2026-12-31", to: "2027-01-01" })).toEqual({ from: "2026-12-30T16:00:00.000Z", to: "2027-01-01T16:00:00.000Z" });
    expect(dayRange({})).toEqual({});
    expect(dayRange({ from: "2027-02-30" })).toEqual({});
  });
  test("the first day may not be after the last", () => {
    expect(daysOk({ from: "2027-01-08", to: "2027-01-08" })).toBe(true);
    expect(daysOk({ from: "2027-01-09", to: "2027-01-08" })).toBe(false);
    expect(daysOk({ from: "8 Jan" })).toBe(false);
    expect(daysOk({})).toBe(true);
  });
  test("times are shown in Philippine time", () => {
    expect(formatWhen("2027-01-07T16:05:00Z")).toBe("8 Jan 2027, 00:05");
    expect(formatWhen("2027-01-07T16:05:00Z", "fil", false)).toBe("8 Ene 2027");
    expect(formatWhen(null)).toBe("");
  });
  test("the overview asks for a period only when days were chosen", () => {
    expect(overviewQuery()).toBe("view=overview");
    expect(overviewQuery({ from: "2027-01-08", to: "2027-01-08" })).toBe("view=overview&from=2027-01-07T16%3A00%3A00.000Z&to=2027-01-08T16%3A00%3A00.000Z");
  });
});

const row = (id: string): FarmerRow => ({
  id, name: id, registeredAt: null, source: "invite_code", code: null, codeLabel: null, farmerType: null, tribe: null, landTenure: null, withdrawn: false,
  helperId: null, helperName: null, ambassadorName: null, plots: 0, areaM2: 0, clumps: c(0), lastActivityAt: null,
});

describe("lists and pages", () => {
  test("the filters go into the request and stay while paging", () => {
    const f = { helper: "AMB11111", search: "  juan  ", farmerType: "tribe_member" as const, tribe: "Tau-Buid", landTenure: "ancestral_domain" as const };
    expect(farmersQuery(f, 50, 0)).toBe("view=farmers&helper=AMB11111&search=juan&farmerType=tribe_member&tribe=Tau-Buid&landTenure=ancestral_domain&limit=50&offset=0");
    expect(farmersQuery(f, 50, 37)).toBe(farmersQuery(f, 50, 0).replace("offset=0", "offset=37"));
    expect(farmersQuery({ helper: "none" }, 50, 0)).toBe("view=farmers&helper=none&limit=50&offset=0");
  });
  test("what the back office would refuse is not sent", () => {
    expect(farmersQuery({ helper: "not an id", tribe: "Unknown", search: "x".repeat(200) }, 999, -5)).toBe(`view=farmers&search=${"x".repeat(80)}&limit=200&offset=0`);
    expect(membersQuery(" ana ", 0, 0)).toBe("view=members&search=ana&limit=50&offset=0");
    expect(activityQuery(50)).toBe("view=activity&limit=50");
    expect(activityQuery(50, 812)).toBe("view=activity&limit=50&before=812");
  });
  test("filters are counted without the search words", () => {
    expect(filterCount({ search: "juan" })).toBe(0);
    expect(filterCount({ helper: "none", tribe: "Iraya", from: "2027-01-01", to: "2027-01-08" })).toBe(3);
  });
  test("a page with fewer rows than asked for loses nothing: the next one starts after what was received", () => {
    let page = addPage(emptyPage<FarmerRow>(), { total: 5, rows: [row("A"), row("B")], received: 2 });
    expect(page.offset).toBe(2);
    expect(page.done).toBe(false);
    page = addPage(page, { total: 5, rows: [row("C")], received: 1 });
    expect(page.offset).toBe(3);
    expect(page.done).toBe(false);
    page = addPage(page, { total: 5, rows: [row("D"), row("E")], received: 2 });
    expect(page.rows.map((r) => r.id)).toEqual(["A", "B", "C", "D", "E"]);
    expect(page.done).toBe(true);
  });
  test("an empty page ends the list, and a row sent twice is shown once", () => {
    const page = addPage(emptyPage<FarmerRow>(), { total: 10, rows: [row("A"), row("B")], received: 2 });
    expect(addPage(page, { total: 10, rows: [row("B"), row("C")], received: 2 }).rows.map((r) => r.id)).toEqual(["A", "B", "C"]);
    expect(addPage(page, { total: 10, rows: [], received: 0 }).done).toBe(true);
  });
  test("a row the phone cannot read still counts for where the next page starts", () => {
    const got = parseFarmers({ ok: true, total: 3, rows: [{ id: "AAAA1111", name: "A", clumps: c(5) }, { name: "no id" }] })!;
    expect(got.rows).toHaveLength(1);
    expect(got.received).toBe(2);
    expect(addPage(emptyPage<FarmerRow>(), got).offset).toBe(2);
  });
  test("farmers, team members and a farmer's land are read as sent", () => {
    const f = parseFarmers({ ok: true, total: 1, rows: [{ id: "AAAA1111", name: "Ana", source: "helper_link", farmerType: "tribe_member", tribe: "Iraya", landTenure: null, plots: 2, areaM2: 15000, clumps: c(300, 200, 100), helperId: "FAC11111", helperName: "Maria" }] })!;
    expect(f.rows[0]).toMatchObject({ source: "helper_link", tribe: "Iraya", landTenure: null, plots: 2, helperName: "Maria" });
    const m = parseMembers({ ok: true, total: 1, rows: [{ id: "FAC11111", name: "Maria", role: "facilitator", registeredAt: "2026-12-01T00:00:00Z", inviterId: null, inviterName: "BST Admin", ambassadorId: "AMB11111", ambassadorName: "Ian" }] })!;
    expect(m.rows[0]).toMatchObject({ inviterName: "BST Admin", ambassadorName: "Ian" });
    const d = parseFarmer({ ok: true, id: "AAAA1111", name: "Ana", plots: [{ plotNumber: 2, revision: 3, areaM2: 15000, clumps: 300, status: "pending", drawnAt: "a", receivedAt: "b", changedAt: "c" }], singleClumps: { ...c(4, 1, 3), firstAt: "x", lastAt: "y" } }, "AAAA1111")!;
    expect(d.plots[0]).toMatchObject({ plotNumber: 2, revision: 3, status: "pending" });
    expect(d.singleClumps.pending).toBe(3);
    // An answer about someone else is never shown under this farmer's name.
    expect(parseFarmer({ ok: true, id: "BBBB2222", plots: [], singleClumps: c(0) }, "AAAA1111")).toBeNull();
  });
  test("older events are asked for with the last id received", () => {
    const first = parseActivity({ ok: true, events: [{ id: 9, kind: "plot", quantity: 1, at: "t", personRole: "farmer" }, { id: 7, kind: "clump", quantity: 4, at: "t", personRole: "farmer" }, { id: 6, kind: "other" }] })!;
    const list = addEvents({ events: [], done: false }, first);
    expect(oldestId(list.events)).toBe(7);
    expect(list.done).toBe(false);
    expect(addEvents(list, { events: [], received: 0 }).done).toBe(true);
    expect(oldestId([])).toBeUndefined();
  });
  test("wording", () => {
    const e = parseActivity({ ok: true, events: [{ id: 1, kind: "registration", quantity: 1, personRole: "facilitator" }, { id: 2, kind: "registration", quantity: 1, personRole: "farmer" }, { id: 3, kind: "fraud", quantity: 2, personRole: "farmer" }] })!.events;
    expect(e.map(eventTitle)).toEqual(["aEvFacilitator", "aEvFarmer", "aEvFraud"]);
    expect(statusKey("pending")).toBe("aStWaiting");
    expect(statusKey("something")).toBeNull();
    expect(typeKey(null)).toBe("aNotRecorded");
    expect(tenureKey(null)).toBe("aNotRecorded");
    expect(tenureKey("ancestral_domain")).toBe("aLandAncestral");
  });
});

describe("who may see admin pages", () => {
  test("only the back office's own yes for the signed-in account counts", () => {
    expect(isAdminAnswer(200, { ok: true, admin: true })).toBe(true);
    expect(isAdminAnswer(200, { ok: true })).toBe(false);
    expect(isAdminAnswer(200, { ok: true, admin: "true" })).toBe(false);
    expect(isAdminAnswer(403, { ok: false, reason: "not_admin" })).toBe(false);
    expect(isAdminAnswer(401, { ok: false, reason: "unauthorized" })).toBe(false);
  });
  test("Farmers, Facilitators and Ambassadors are refused", () => {
    expect(refusal(403, { ok: false, reason: "not_admin" })).toBe("not_admin");
    expect(refusal(401, { ok: false, reason: "unauthorized" })).toBe("ended");
    expect(refusal(400, { ok: false, reason: "invalid" })).toBe("invalid");
    expect(refusal(404, { ok: false, reason: "farmer_unknown" })).toBe("unknown");
    expect(refusal(500, { ok: false, reason: "server_error" })).toBe("failed");
    expect(refusal(200, { ok: false })).toBe("failed");
    expect(refusal(200, { ok: true })).toBeNull();
  });
  test("the admin page is on the menu only for a confirmed admin, and never for a farmer", () => {
    expect(homeTiles("user", "admin")[0]).toBe("admin");
    expect(homeTiles("ambassador", "admin")).toContain("admin");
    expect(homeTiles("facilitator", "admin")).toContain("admin");
    for (const role of ["user", "facilitator", "ambassador"] as const) {
      expect(homeTiles(role)).not.toContain("admin");
      expect(homeTiles(role, "in")).not.toContain("admin");
      expect(homeTiles(role, "out")).not.toContain("admin");
    }
    for (const account of [undefined, "out", "in", "admin"] as const) expect(homeTiles("farmer", account)).toEqual(["land", "plots", "saved", "settings"]);
    // A Facilitator's or Ambassador's own pages stay where they were.
    expect(homeTiles("ambassador", "admin").filter((t) => t !== "admin")).toEqual(homeTiles("ambassador"));
    expect(homeTiles("user", "out")).toEqual(["dashboard", "account", "settings"]);
  });
});

describe("phone alerts", () => {
  const now: Prefs = { enabled: false, mode: "instant", registrations: true, plots: true, clumps: true, fraud: true };
  test("alerts are off until the admin switches them on, and not delivered until BST linked its service", () => {
    expect(parsePush({ ok: true, devices: [] })).toMatchObject({ enabled: false, mode: "instant", configured: false, devices: [] });
    const p = parsePush({ ok: true, enabled: true, mode: "digest", registrations: true, plots: false, clumps: true, fraud: false, configured: true, devices: [{ platform: "android", appVersion: "1.4.0", lastSeenAt: "t", token: "secret" }] })!;
    expect(p).toMatchObject({ enabled: true, mode: "digest", plots: false, configured: true });
    // A token never comes along, even if one were sent.
    expect(JSON.stringify(p)).not.toContain("secret");
  });
  test("only what changed is sent, and nothing when nothing changed", () => {
    expect(prefsChange(now, { enabled: true })).toEqual({ enabled: true });
    expect(prefsChange(now, { mode: "digest", plots: true })).toEqual({ mode: "digest" });
    expect(prefsChange(now, { plots: true })).toBeNull();
    expect(prefsChange(now, {})).toBeNull();
  });
  test("a test counts only when a phone got it", () => {
    expect(testOutcome(200, { ok: true, sent: 1, failed: 0, stale: 0 })).toBe("sent");
    expect(testOutcome(200, { ok: true, sent: 0, failed: 1, stale: 0 })).toBe("none");
    expect(testOutcome(409, { ok: false, reason: "not_configured" })).toBe("not_configured");
    expect(testOutcome(409, { ok: false, reason: "no_device" })).toBe("no_device");
    expect(testOutcome(403, { ok: false, reason: "not_admin" })).toBe("not_admin");
  });
  test("a phone whose admin never switched alerts on here registers nothing", () => {
    expect(tokenPlan(null, "new")).toEqual({ register: null, remove: null });
    expect(tokenPlan("old", null)).toEqual({ register: null, remove: null });
  });
  test("a replaced token is registered and the old one taken back", () => {
    expect(tokenPlan("old", "new")).toEqual({ register: "new", remove: "old" });
    expect(tokenPlan("same", "same")).toEqual({ register: "same", remove: null });
  });
  test("leaving: forgotten only with the back office's confirmation, otherwise marked as left behind", () => {
    expect(leavePlan(null, false)).toBe("nothing");
    expect(leavePlan("tok", true)).toBe("forget");
    expect(leavePlan("tok", false)).toBe("leftBehind");
  });
  test("an admin alert shows in the open app only to a signed-in admin; the phone's own notices always show", () => {
    const alert = { kind: "plot", screen: "admin-statistics" };
    expect(isAdminAlert(alert)).toBe(true);
    expect(isAdminAlert({})).toBe(false);
    expect(mayShowAlert(alert, { signedIn: true, admin: true })).toBe(true);
    expect(mayShowAlert(alert, { signedIn: true, admin: false })).toBe(false);
    expect(mayShowAlert(alert, { signedIn: true, admin: null })).toBe(false);
    expect(mayShowAlert(alert, { signedIn: false, admin: true })).toBe(false);
    expect(mayShowAlert(undefined, { signedIn: false, admin: null })).toBe(true);
  });
});
