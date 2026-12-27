import { describe, expect, test } from "bun:test";

import { inviteFromScan } from "./invite";
import { canSubmitTeam, inviteUsable, parseHelperTerms, parseTeamInvite, phMobile, teamBody, teamProblems, teamRefusal, teamTokenFromScan } from "./team";

const token = "0123456789abcdef".repeat(4);
const good = { fullName: "Maria Santos", email: "maria@example.com", phone: "0917 123 4567", password: "longenough" };
const terms = { version: "2026-01", text: { en: "Terms", fil: "Tuntunin" } };

describe("BST's invitation for a Facilitator or Ambassador", () => {
  test("it is found in the admin's link, in the app's own link, or alone", () => {
    expect(teamTokenFromScan(`https://www.bamboosynergytec.com/join-team?token=${token}`)).toBe(token);
    expect(teamTokenFromScan(`pacb44ef1b9eb4e74aec29144de6cf9b2://?invite=${token}`)).toBe(token);
    expect(teamTokenFromScan(`  ${token.toUpperCase()} `)).toBe(token);
  });

  test("a farmer's 6-character invite code is not an invitation, and an invitation is not an invite code", () => {
    expect(teamTokenFromScan("64T-U4B")).toBeNull();
    expect(teamTokenFromScan("https://www.bamboosynergytec.com/r/64TU4B")).toBeNull();
    expect(inviteFromScan(`https://www.bamboosynergytec.com/join-team?token=${token}`)).toBeNull();
  });

  test("role, country and areas come from BST and nothing else is taken as a role", () => {
    const invite = parseTeamInvite({ role: "facilitator", country: "PH", country_name: "Philippines", province: "Oriental Mindoro; Mindoro", default_language: "fil", ambassador_name: "Ana Cruz", email_locked: true });
    expect(invite).toEqual({ role: "facilitator", country: "PH", countryName: "Philippines", areas: ["Oriental Mindoro", "Mindoro"], language: "fil", ambassadorName: "Ana Cruz", emailLocked: true, teamName: null });
    expect(parseTeamInvite({ role: "admin", country: "PH" })).toBeNull();
    expect(parseTeamInvite({ error: "Invitation expired, revoked or already used" })).toBeNull();
  });

  test("an invitation in the Philippines without areas cannot be completed", () => {
    expect(inviteUsable(parseTeamInvite({ role: "ambassador", country: "PH", province: "" })!)).toBe(false);
    expect(inviteUsable(parseTeamInvite({ role: "ambassador", country: "KE", province: "" })!)).toBe(true);
  });
});

describe("registering as a Facilitator or Ambassador", () => {
  test("a Philippine mobile number is needed, written any of the usual ways", () => {
    expect(phMobile("0917 123 4567")).toBe("+639171234567");
    expect(phMobile("+63 (917) 123-4567")).toBe("+639171234567");
    expect(phMobile("639171234567")).toBe("+639171234567");
    expect(phMobile("917 123 4567")).toBeNull();
    expect(phMobile("+1 555 123 4567")).toBeNull();
  });

  test("name, email, mobile number and a password of at least 8 characters are all needed", () => {
    expect(teamProblems(good)).toEqual([]);
    expect(teamProblems({ fullName: "M", email: "maria@", phone: "123", password: "short" })).toEqual(["fullName", "email", "phone", "password"]);
    expect(teamProblems({ ...good, password: "1234567" })).toEqual(["password"]);
    expect(teamProblems({ ...good, password: "12345678" })).toEqual([]);
  });

  test("the terms shown are BST's own, with BST's amounts written in", () => {
    const parsed = parseHelperTerms({ facilitator_terms_version: "2026-01", facilitator_terms_en: "₱{direct rate} and ₱{supervision rate}", facilitator_terms_fil: "", field_facilitator_rate_per_clump: "0.80", field_ambassador_rate_per_clump: "0.20" });
    expect(parsed).toEqual({ version: "2026-01", text: { en: "₱0.80 and ₱0.20", fil: "₱0.80 and ₱0.20" } });
    expect(parseHelperTerms({ facilitator_terms_version: "", facilitator_terms_en: "Text" })).toBeNull();
    expect(parseHelperTerms({ facilitator_terms_version: "2026-01" })).toBeNull();
  });

  test("nothing is sent without internet, a photo, the terms, or with either box empty", () => {
    const all = { online: true, photo: "abc", details: good, consent: true, accepted: true, terms };
    expect(canSubmitTeam(all)).toBe(true);
    expect(canSubmitTeam({ ...all, online: false })).toBe(false);
    expect(canSubmitTeam({ ...all, photo: null })).toBe(false);
    expect(canSubmitTeam({ ...all, consent: false })).toBe(false);
    expect(canSubmitTeam({ ...all, accepted: false })).toBe(false);
    expect(canSubmitTeam({ ...all, terms: null })).toBe(false);
  });

  test("the request carries the terms version that was shown and never a role or an area", () => {
    const body = teamBody({ token, details: { ...good, fullName: " Maria   Santos ", email: " Maria@Example.com " }, photo: "abc", terms, locale: "fil" });
    expect(body).toEqual({
      action: "register", token, name: "Maria Santos", email: "maria@example.com", phone: "+639171234567", password: "longenough",
      photo: "data:image/jpeg;base64,abc", consent: true, helper_terms_accepted: true, helper_terms_version: "2026-01", helper_terms_language: "fil",
    });
    expect(Object.keys(body)).not.toContain("role");
    expect(Object.keys(body)).not.toContain("province");
  });

  test("each refusal keeps its own reason", () => {
    expect(teamRefusal(410, { error: "Invitation expired, revoked or already used" })).toBe("gone");
    expect(teamRefusal(400, { error: "Use the email address this invitation was issued for" })).toBe("emailLocked");
    expect(teamRefusal(400, { error: "Registration could not be completed. The email may already have an account, or the invitation is no longer available." })).toBe("emailTaken");
    expect(teamRefusal(400, { error: "Accept the current facilitator incentive terms before registering." })).toBe("termsOutdated");
    expect(teamRefusal(400, { error: "Invalid profile photograph" })).toBe("photo");
    expect(teamRefusal(500, { error: "Unable to process request. Please try again." })).toBe("failed");
  });
});
