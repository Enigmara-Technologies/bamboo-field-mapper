import { describe, expect, test } from "bun:test";

import { badgeHtml, badgeLink, badgeStatus, currentBadge, parseBadges } from "./badge";

const id = "3f2b6c1e-8a4d-4b7a-9c0e-1d2f3a4b5c6d";
const row = (over: object = {}) => ({
  id, serial: "BST-FAC-3F2B6C1E", public_name: "Maria <Santos>", role: "facilitator", country: "Philippines", province: "Oriental Mindoro; Mindoro",
  ambassador_name: "Ana Cruz", issued_at: "2026-06-01T00:00:00Z", expires_at: "2027-06-01T00:00:00Z", revoked_at: null, width_mm: 108, height_mm: 85, folded: true, ...over,
});
const now = Date.parse("2026-12-27T00:00:00Z");

describe("the badge of a Facilitator or Ambassador", () => {
  test("it is good until its end date, unless BST withdrew it", () => {
    const [badge] = parseBadges([row()]);
    expect(badgeStatus(badge, now)).toBe("valid");
    expect(badgeStatus(badge, Date.parse("2027-06-01T00:00:00Z"))).toBe("expired");
    expect(badgeStatus(parseBadges([row({ revoked_at: "2026-07-01T00:00:00Z" })])[0], now)).toBe("revoked");
  });

  test("the newest good badge is shown; a withdrawn one only when there is no other", () => {
    const other = "aaaaaaaa-8a4d-4b7a-9c0e-1d2f3a4b5c6d";
    const badges = parseBadges([row({ revoked_at: "2026-12-01T00:00:00Z", issued_at: "2026-11-01T00:00:00Z" }), row({ id: other, issued_at: "2026-06-01T00:00:00Z" })]);
    expect(currentBadge(badges, now)?.id).toBe(other);
    expect(currentBadge(parseBadges([row({ revoked_at: "2026-12-01T00:00:00Z" })]), now)?.revoked).toBe(true);
    expect(currentBadge([], now)).toBeNull();
  });

  test("rows without an ID, a serial or an end date are no badge", () => {
    expect(parseBadges([row({ id: "x" }), row({ serial: "" }), row({ expires_at: "soon" }), null])).toEqual([]);
  });

  test("the printed badge has its real size, the check address, the serial and the no-payment warning", () => {
    const [badge] = parseBadges([row()]);
    const html = badgeHtml({ badge, photo: null, validUntil: "01/06/2027" });
    expect(html).toContain("width: 54mm; height: 85mm");
    expect(html).toContain("BST-FAC-3F2B6C1E");
    expect(html).toContain("NOT AUTHORISED TO COLLECT PAYMENTS");
    expect(html).toContain("NO PAYMENT AUTHORITY");
    expect(html).toContain("01/06/2027");
    expect(badgeLink(id)).toBe(`https://www.bamboosynergytec.com/verify/badge/${id}`);
    // A name is text, never markup.
    expect(html).toContain("Maria &lt;Santos&gt;");
    expect(html).not.toContain("<Santos>");
  });
});
