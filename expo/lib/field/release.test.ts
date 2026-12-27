import { describe, expect, test } from "bun:test";

import {
  agreeAnswer, agreeBody, agreeNeedsAccount, canAgree, compareVersions, homeTiles, mayRecordLand, parseAccount, parseApp, parseTerms, termsDueFor,
  UPDATE_SNOOZE_MS, updateDue, versionCodeFor, whatsNewDue, type TermsDoc,
} from "./release";

const app = { version: "1.2.0", url: "https://www.bamboosynergytec.com/app/bst-field.apk", notes: { en: ["Faster maps"], fil: ["Mas mabilis na mapa"] } };

describe("a newer app", () => {
  test("versions are compared number by number, not as text", () => {
    expect(compareVersions("1.10.0", "1.9.9")).toBeGreaterThan(0);
    expect(compareVersions("1.2", "1.2.0")).toBe(0);
    expect(compareVersions("1.1.9", "1.2.0")).toBeLessThan(0);
    expect(compareVersions("soon", "1.0.0")).toBe(0);
  });

  test("the person is told only when the back office offers a newer app than the one installed", () => {
    expect(updateDue(app, "1.1.0", null, 0)).toBe(true);
    expect(updateDue(app, "1.2.0", null, 0)).toBe(false);
    expect(updateDue(app, "1.3.0", null, 0)).toBe(false);
    expect(updateDue(null, "1.1.0", null, 0)).toBe(false);
  });

  test("'later' keeps it quiet for a day, and only for that version", () => {
    const at = 1_000_000;
    expect(updateDue(app, "1.1.0", { version: "1.2.0", at }, at + UPDATE_SNOOZE_MS - 1)).toBe(false);
    expect(updateDue(app, "1.1.0", { version: "1.2.0", at }, at + UPDATE_SNOOZE_MS)).toBe(true);
    expect(updateDue(app, "1.1.0", { version: "1.1.5", at }, at + 1)).toBe(true);
  });

  test("a download address that is not https, or no version, is not offered", () => {
    expect(parseApp({ ...app, url: "http://example.com/a.apk" })).toBeNull();
    expect(parseApp({ ...app, version: "new" })).toBeNull();
    expect(parseApp(null)).toBeNull();
  });

  test("changes come in both languages; a missing language shows the other", () => {
    expect(parseApp({ ...app, notes: { en: "- One\n- Two\n" } })?.notes).toEqual({ en: ["One", "Two"], fil: ["One", "Two"] });
    expect(parseApp(app)).toEqual(app);
  });

  test("'what is new' shows once after an update, never on a fresh install", () => {
    expect(whatsNewDue(undefined, "1.1.0", false)).toBe(false);
    expect(whatsNewDue(undefined, "1.1.0", true)).toBe(true);
    expect(whatsNewDue("1.0.0", "1.1.0", true)).toBe(true);
    expect(whatsNewDue("1.1.0", "1.1.0", true)).toBe(false);
  });
});

describe("updated terms", () => {
  const body = {
    ok: true, farmerId: "AAAA1111", accepted: false, termsVersion: "2026-03", operator: "BST",
    terms: { en: "New terms", fil: "Bagong tuntunin" },
    decisions: [{ id: "terms", required: true, en: "I agree", fil: "Sumasang-ayon ako" }, { id: "news", required: false, en: "Send me news", fil: "Padalhan ako ng balita" }],
  };
  const doc = parseTerms(body, "AAAA1111") as TermsDoc;

  test("a person the back office says has not agreed is held; one who has agreed is not", () => {
    expect(termsDueFor(parseAccount({ farmerId: "AAAA1111", role: "farmer", terms: { version: "2026-03", accepted: false } }, "AAAA1111"))).toBe("2026-03");
    expect(termsDueFor(parseAccount({ farmerId: "AAAA1111", role: "farmer", terms: { version: "2026-03", accepted: true } }, "AAAA1111"))).toBeNull();
    // The back office said nothing about terms: nothing changes on the phone.
    expect(termsDueFor(parseAccount({ farmerId: "AAAA1111", role: "farmer" }, "AAAA1111"))).toBeUndefined();
  });

  test("an answer about someone else is ignored", () => {
    expect(parseAccount({ farmerId: "BBBB2222", role: "farmer", terms: { version: "2026-03", accepted: false } }, "AAAA1111")).toBeNull();
    expect(parseTerms(body, "BBBB2222")).toBeNull();
  });

  test("the terms are shown only with text to read and a box that must be ticked", () => {
    expect(doc.version).toBe("2026-03");
    expect(parseTerms({ ...body, terms: {} }, "AAAA1111")).toBeNull();
    expect(parseTerms({ ...body, decisions: [body.decisions[1]] }, "AAAA1111")).toBeNull();
    expect(parseTerms({ ...body, accepted: true }, "AAAA1111")).toBe("accepted");
  });

  test("agreeing needs every required box; optional ones may stay empty", () => {
    expect(canAgree(doc, [])).toBe(false);
    expect(canAgree(doc, ["news"])).toBe(false);
    expect(canAgree(doc, ["terms"])).toBe(true);
  });

  test("the agreement names the person, the version and only boxes the back office asked about", () => {
    const sent = agreeBody({ farmerId: "AAAA1111", doc, ticked: ["terms", "made-up"], locale: "fil", requestId: "r1", clientTime: "t", appVersion: "1.1.0" });
    expect(sent).toEqual({ farmerId: "AAAA1111", termsVersion: "2026-03", consents: ["terms"], locale: "fil", requestId: "r1", clientTime: "t", appVersion: "1.1.0" });
  });

  test("it counts only when the back office confirms this person and this version", () => {
    expect(agreeAnswer({ ok: true, farmerId: "AAAA1111", termsVersion: "2026-03" }, "AAAA1111", "2026-03")).toBe(true);
    expect(agreeAnswer({ ok: true, farmerId: "AAAA1111", termsVersion: "2026-02" }, "AAAA1111", "2026-03")).toBe(false);
    expect(agreeAnswer({ ok: true, farmerId: "BBBB2222", termsVersion: "2026-03" }, "AAAA1111", "2026-03")).toBe(false);
    expect(agreeAnswer({ ok: false }, "AAAA1111", "2026-03")).toBe(false);
  });
});

describe("one app for every role", () => {
  test("a farmer, and someone whose role is not known yet, lands on a main menu with the land tools first", () => {
    expect(homeTiles("farmer")).toEqual(["land", "plots", "saved", "settings"]);
    expect(homeTiles(undefined)).toEqual(homeTiles("farmer"));
  });

  test("every role's main menu leads to the settings, where people sign out", () => {
    for (const role of ["farmer", "facilitator", "ambassador", "user", undefined] as const) expect(homeTiles(role)).toContain("settings");
  });

  test("only Facilitators and Ambassadors can hand the phone to a farmer to record on it", () => {
    expect(homeTiles("facilitator")).toContain("handover");
    expect(homeTiles("ambassador")).toContain("handover");
    expect(homeTiles("farmer")).not.toContain("handover");
    expect(homeTiles("user")).not.toContain("handover");
    expect(homeTiles("user")).not.toContain("land");
  });

  test("only Ambassadors see their Facilitators; platform users see no helper pages", () => {
    expect(homeTiles("ambassador")).toContain("facilitators");
    expect(homeTiles("facilitator")).not.toContain("facilitators");
    expect(homeTiles("facilitator")).toContain("codes");
    expect(homeTiles("user")).not.toContain("codes");
    expect(homeTiles("user")).not.toContain("incentives");
  });

  test("Facilitators and Ambassadors find their badge and their file vault; BST members and farmers do not", () => {
    for (const role of ["facilitator", "ambassador"] as const) {
      expect(homeTiles(role)).toContain("badge");
      expect(homeTiles(role)).toContain("vault");
    }
    expect(homeTiles("user")).not.toContain("badge");
    expect(homeTiles("farmer")).not.toContain("vault");
  });

  test("a farmer agrees to terms with their ID; everyone with a BST account must sign in to agree", () => {
    expect(agreeNeedsAccount("farmer")).toBe(false);
    expect(agreeNeedsAccount(undefined)).toBe(false);
    expect(agreeNeedsAccount("facilitator")).toBe(true);
    expect(agreeNeedsAccount("ambassador")).toBe(true);
    expect(agreeNeedsAccount("user")).toBe(true);
  });

  test("farmers, Facilitators and Ambassadors can record bamboo land; other BST members cannot", () => {
    for (const role of ["facilitator", "ambassador"] as const) expect(homeTiles(role)).toContain("land");
    expect(homeTiles("user")).toEqual(["dashboard", "settings"]);
    expect(mayRecordLand("user")).toBe(false);
    expect(mayRecordLand("farmer")).toBe(true);
    expect(mayRecordLand("facilitator")).toBe(true);
    expect(mayRecordLand(undefined)).toBe(true);
  });
});

describe("the Android release", () => {
  const cfg = (require("../../app.json") as { expo: { version: string; android: { versionCode: number; package: string } } }).expo;

  test("the version code rises with every version", () => {
    expect(versionCodeFor("1.1.0")).toBe(10100);
    expect(versionCodeFor("1.2.0")).toBeGreaterThan(versionCodeFor("1.1.9"));
    expect(versionCodeFor("2.0.0")).toBeGreaterThan(versionCodeFor("1.99.99"));
  });

  test("the app is released with three numbers and a version code that is high enough", () => {
    expect(cfg.version).toMatch(/^\d{1,2}\.\d{1,2}\.\d{1,2}$/);
    expect(cfg.android.versionCode).toBeGreaterThanOrEqual(versionCodeFor(cfg.version));
  });

  test("the app keeps its package name, or phones would install it as a second app", () => {
    expect(cfg.android.package).toBe("app.pacb44ef1b9eb4e74aec29144de6cf9b2");
  });
});
