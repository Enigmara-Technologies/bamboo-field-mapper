import { describe, expect, test } from "bun:test";

import {
  base64Bytes, canSubmit, clientTime, codeRefusal, cropBox, detailsProblems, emptyDetails, groupInvite, inviteFromScan, MINDORO_TRIBES, missingConsents,
  normaliseInvite, parseInvite, registerAnswer, registerBody, registerRefusal, shownDecisions, validInvite, whoMissing, type Details,
} from "./invite";

const answer = (patch: Record<string, unknown> = {}) => ({
  ok: true, code: "K7M2QX", kind: "personal", event: null,
  facilitator: { id: "565THS4G", name: "Maria Santos", role: "facilitator", place: "Calapan" },
  operator: "Field Registration Technologies LLC (Missouri, USA)", termsVersion: "2026-12", appUrl: null,
  terms: { en: "English terms", fil: "Mga tuntunin" },
  decisions: [
    { id: "adult", required: true, en: "I am at least 18 years old.", fil: "18 taong gulang na ako." },
    { id: "terms", required: true, en: "I agree.", fil: "Sang-ayon ako." },
    { id: "community", required: false, requiredWhen: "tribe_or_domain", en: "Community.", fil: "Komunidad." },
  ],
  photo: { required: true, format: "image/jpeg", width: 512, height: 640, maxBytes: 1500000 },
  ...patch,
});
const juan: Details = { ...emptyDetails, fullName: "Juan Dela Cruz", phone: "0917 123 4567", kind: "individual" };
const iraya: Details = { ...juan, kind: "tribe", tribe: "Iraya", land: "ancestral" };

describe("invite codes", () => {
  test("typed codes become capitals with no spaces or dashes", () => {
    expect(normaliseInvite(" k7m-2qx ")).toBe("K7M2QX");
    expect(groupInvite("K7M2QX")).toBe("K7M-2QX");
  });

  test("a code has 6 characters and never 0, 1, I, L or O", () => {
    expect(validInvite("K7M2QX")).toBe(true);
    for (const bad of ["K7M2Q", "K7M2QXA", "K7M2Q0", "K7M2Q1", "K7M2QI", "K7M2QL", "K7M2QO", "k7m2qx"]) expect(validInvite(bad)).toBe(false);
  });

  test("an 8-character BST ID is not an invite code", () => {
    expect(validInvite(normaliseInvite("565THS4G"))).toBe(false);
  });

  test("a scanned QR code may hold the helper's address or only the code", () => {
    expect(inviteFromScan("https://www.bamboosynergytec.com/r/K7M2QX")).toBe("K7M2QX");
    expect(inviteFromScan("https://www.bamboosynergytec.com/r/k7m2qx/")).toBe("K7M2QX");
    expect(inviteFromScan("K7M-2QX")).toBe("K7M2QX");
    expect(inviteFromScan("myapp://?invite=k7m2qx")).toBe("K7M2QX");
    expect(inviteFromScan("https://example.com/menu")).toBeNull();
    expect(inviteFromScan("565THS4G")).toBeNull();
  });

  test("each refusal keeps its own reason; anything else is a failed check", () => {
    for (const r of ["code_unknown", "code_closed", "code_expired", "code_full", "helper_inactive"]) expect(codeRefusal({ ok: false, reason: r })).toBe(r as never);
    expect(codeRefusal({ ok: false, reason: "something" })).toBe("server_error");
    expect(codeRefusal(null)).toBe("server_error");
  });

  test("the terms and boxes come from the back office's answer", () => {
    const invite = parseInvite(answer())!;
    expect(invite.facilitator).toEqual({ id: "565THS4G", name: "Maria Santos", role: "facilitator", place: "Calapan" });
    expect(invite.termsVersion).toBe("2026-12");
    expect(invite.terms.fil).toBe("Mga tuntunin");
    expect(invite.decisions.map((d) => d.id)).toEqual(["adult", "terms", "community"]);
  });

  test("an answer without terms or without boxes is not shown as a good code", () => {
    expect(parseInvite(answer({ terms: { en: "", fil: "" } }))).toBeNull();
    expect(parseInvite(answer({ decisions: [] }))).toBeNull();
    expect(parseInvite({ ok: false, reason: "code_unknown" })).toBeNull();
  });
});

describe("registering a person", () => {
  const invite = parseInvite(answer())!;

  test("a name of 2 to 120 characters and a phone number of 7 to 15 digits are needed", () => {
    expect(detailsProblems(juan)).toEqual([]);
    expect(detailsProblems({ ...juan, fullName: "J" })).toEqual(["fullName"]);
    expect(detailsProblems({ ...juan, phone: "123456" })).toEqual(["phone"]);
    expect(detailsProblems({ ...juan, phone: "1234567890123456" })).toEqual(["phone"]);
    expect(detailsProblems({ ...juan, phone: "call me" })).toEqual(["phone"]);
    expect(detailsProblems({ ...juan, phone: "+63 (917) 123-4567" })).toEqual([]);
  });

  test("the email may stay empty", () => {
    expect(detailsProblems({ ...juan, email: "juan@example.com" })).toEqual([]);
    expect(detailsProblems({ ...juan, email: "juan@" })).toEqual(["email"]);
  });

  test("a tribe member picks one of the eight tribes of Mindoro", () => {
    expect([...MINDORO_TRIBES]).toEqual(["Alangan", "Bangon", "Buhid", "Hanunoo", "Iraya", "Ratagnon", "Tadyawan", "Tau-Buid"]);
  });

  test("everyone says tribe member or individual farmer; only a tribe member is asked for tribe and land", () => {
    expect(whoMissing(emptyDetails)).toBe("kind");
    expect(whoMissing({ kind: "individual", tribe: null, land: null })).toBeNull();
    expect(whoMissing({ kind: "tribe", tribe: null, land: null })).toBe("tribe");
    expect(whoMissing({ kind: "tribe", tribe: "Buhid", land: null })).toBe("land");
    expect(whoMissing({ kind: "tribe", tribe: "Buhid", land: "titled" })).toBeNull();
    expect(whoMissing({ kind: "tribe", tribe: "Buhid", land: "ancestral" })).toBeNull();
  });

  test("every box starts empty and each required one must be ticked", () => {
    expect(missingConsents(invite.decisions, [], juan)).toEqual(["adult", "terms"]);
    expect(missingConsents(invite.decisions, ["adult"], juan)).toEqual(["terms"]);
    expect(missingConsents(invite.decisions, ["adult", "terms"], juan)).toEqual([]);
  });

  test("the community box is shown and needed only for a tribe member", () => {
    expect(shownDecisions(invite.decisions, juan).map((d) => d.id)).toEqual(["adult", "terms"]);
    expect(shownDecisions(invite.decisions, iraya).map((d) => d.id)).toEqual(["adult", "terms", "community"]);
    expect(missingConsents(invite.decisions, ["adult", "terms"], iraya)).toEqual(["community"]);
    expect(missingConsents(invite.decisions, ["adult", "terms"], { ...iraya, land: "titled" })).toEqual(["community"]);
  });

  test("nothing can be sent without internet, without a photo or with a required box empty", () => {
    const ready = { online: true, photo: "abc", invite, ticked: ["adult", "terms"], details: juan };
    expect(canSubmit(ready)).toBe(true);
    expect(canSubmit({ ...ready, online: false })).toBe(false);
    expect(canSubmit({ ...ready, photo: null })).toBe(false);
    expect(canSubmit({ ...ready, ticked: ["adult"] })).toBe(false);
    expect(canSubmit({ ...ready, details: iraya })).toBe(false);
    expect(canSubmit({ ...ready, ticked: ["adult", "terms", "community"], details: iraya })).toBe(true);
    // The questions come first: nothing is sent while one is open.
    expect(canSubmit({ ...ready, details: { ...juan, kind: null } })).toBe(false);
    expect(canSubmit({ ...ready, ticked: ["adult", "terms", "community"], details: { ...iraya, land: null } })).toBe(false);
  });

  test("the request carries the terms version shown, the ticked boxes and no empty fields", () => {
    const at = new Date(2026, 11, 27, 8, 0, 0);
    const body = registerBody({ requestId: "r-1", invite, details: { ...juan, fullName: "  Juan   Dela Cruz " }, locale: "fil", ticked: ["terms", "adult", "community"], photo: "abc", at });
    expect(body.fullName).toBe("Juan Dela Cruz");
    expect(body.termsVersion).toBe("2026-12");
    expect(body.locale).toBe("fil");
    // A box the person was never shown is not sent, even if it was ticked before the tribe was removed.
    expect(body.consents).toEqual(["adult", "terms"]);
    expect(body.email).toBeUndefined();
    expect(body.tribe).toBeUndefined();
    expect(body.farmerType).toBe("individual");
    expect(JSON.parse(JSON.stringify(body))).not.toHaveProperty("ancestralDomain");
    expect(JSON.parse(JSON.stringify(body))).not.toHaveProperty("landTenure");
    expect(body.clientTime.startsWith("2026-12-27T08:00:00")).toBe(true);
    expect(clientTime(at)).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/);
  });

  test("a tribe member's tribe and land go along; an individual farmer's leftover answers do not", () => {
    const at = new Date(2026, 11, 27, 8, 0, 0);
    const send = (details: Details) => registerBody({ requestId: "r-1", invite, details, locale: "en", ticked: ["adult", "terms", "community"], photo: "abc", at });
    const domain = send(iraya);
    expect(domain.farmerType).toBe("tribe_member");
    expect(domain.tribe).toBe("Iraya");
    expect(domain.landTenure).toBe("ancestral_domain");
    expect(domain.ancestralDomain).toBe("Iraya ancestral domain");
    expect(domain.consents).toEqual(["adult", "terms", "community"]);
    const titled = send({ ...iraya, tribe: "Tau-Buid", land: "titled" });
    expect(titled.tribe).toBe("Tau-Buid");
    expect(titled.landTenure).toBe("titled");
    expect(titled.ancestralDomain).toBeUndefined();
    // They first said tribe member, went back and chose individual farmer.
    const changed = send({ ...iraya, kind: "individual" });
    expect(changed.farmerType).toBe("individual");
    expect(changed.tribe).toBeUndefined();
    expect(changed.landTenure).toBeUndefined();
    expect(changed.consents).toEqual(["adult", "terms"]);
  });

  test("only an answer with a BST ID counts as registered", () => {
    expect(registerAnswer({ ok: true, farmerId: "3V9F99J1", name: "Juan Dela Cruz", facilitator: { id: "565THS4G", name: "Maria Santos", role: "facilitator" } }))
      .toEqual({ farmerId: "3V9F99J1", name: "Juan Dela Cruz", facilitator: { id: "565THS4G", name: "Maria Santos" } });
    expect(registerAnswer({ ok: true, farmerId: "3V9F99J1", name: "Juan", repeated: true })?.farmerId).toBe("3V9F99J1");
    expect(registerAnswer({ ok: true })).toBeNull();
    expect(registerAnswer({ ok: false, reason: "server_error" })).toBeNull();
  });

  test("refusals name the field or the reason", () => {
    expect(registerRefusal({ ok: false, reason: "invalid", field: "phone" })).toEqual({ reason: "invalid", field: "phone" });
    expect(registerRefusal({ ok: false, reason: "consent_required", field: "adult" })).toEqual({ reason: "consent_required", field: "adult" });
    expect(registerRefusal({ ok: false, reason: "terms_outdated", termsVersion: "2026-02" })).toEqual({ reason: "terms_outdated" });
    expect(registerRefusal({ ok: false, reason: "code_full" })).toEqual({ reason: "code_full" });
    expect(registerRefusal("<html>")).toEqual({ reason: "server_error" });
  });

  test("the photo is cut to 4 wide by 5 high from the middle", () => {
    expect(cropBox(3000, 4000)).toEqual({ originX: 0, originY: 125, width: 3000, height: 3750 });
    expect(cropBox(4000, 3000)).toEqual({ originX: 800, originY: 0, width: 2400, height: 3000 });
    expect(cropBox(512, 640)).toEqual({ originX: 0, originY: 0, width: 512, height: 640 });
  });

  test("the size of a photo is counted in bytes, not in letters", () => {
    expect(base64Bytes("QUJD")).toBe(3);
    expect(base64Bytes("data:image/jpeg;base64,QUI=")).toBe(2);
  });
});
