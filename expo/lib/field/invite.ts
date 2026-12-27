import { validFarmerId } from "./rules";

/** The languages the registration texts exist in. */
export type Locale = "en" | "fil";

/** An invite code has 6 characters; a BST ID has 8. The two are never the same thing. */
export const INVITE_LENGTH = 6;
const INVITE = /^[2-9A-HJKMNP-Z]{6}$/;

/** What the person typed, the way the back office wants it: capitals, no spaces or dashes. */
export function normaliseInvite(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]/g, "");
}
export function validInvite(code: string): boolean {
  return INVITE.test(code);
}
/** Shown the way people say it: ABC-DEF. */
export function groupInvite(code: string): string {
  return code.length > 3 ? `${code.slice(0, 3)}-${code.slice(3)}` : code;
}
/** The address a helper's printed QR code holds. */
export function inviteLink(code: string): string {
  return `https://www.bamboosynergytec.com/r/${code}`;
}

/**
 * The invite code in a scanned QR code or an opened link: the last part of an address (…/r/K7M2QX),
 * its `invite` value (…?invite=K7M2QX), or the code by itself. Null when it holds no invite code.
 */
export function inviteFromScan(text: string): string | null {
  const raw = text.trim();
  const tries: string[] = [];
  const query = /[?&]invite=([^&#]*)/i.exec(raw);
  if (query) tries.push(query[1]);
  const address = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*([^?#]*)/i.exec(raw);
  if (address) {
    const parts = address[1].split("/").filter(Boolean);
    if (parts.length) tries.push(parts[parts.length - 1]);
  } else {
    tries.push(raw);
  }
  for (const part of tries) {
    let plain = part;
    try {
      plain = decodeURIComponent(part);
    } catch {
      // Used as it is.
    }
    const code = normaliseInvite(plain);
    if (validInvite(code)) return code;
  }
  return null;
}

/** One box the person ticks or leaves empty. The words come from the back office. */
export interface Decision {
  id: string;
  required: boolean;
  /** Asked for only when the person named a tribe or an ancestral domain. */
  whenCommunity: boolean;
  en: string;
  fil: string;
}

/** What the back office says about an invite code: who gave it, and the terms to show. */
export interface Invite {
  code: string;
  kind: "personal" | "event";
  event: { label: string; place: string | null } | null;
  facilitator: { id: string; name: string; role: "facilitator" | "ambassador"; place: string | null };
  operator: string;
  termsVersion: string;
  terms: { en: string; fil: string };
  decisions: Decision[];
  photo: { width: number; height: number; maxBytes: number };
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const whole = (v: unknown, fallback: number) => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : fallback);

/** The back office's answer to "is this code good?", when it says yes in a way the phone understands. */
export function parseInvite(body: unknown): Invite | null {
  const b = body as Record<string, unknown> | null;
  if (!b || b.ok !== true) return null;
  const code = normaliseInvite(str(b.code));
  const f = b.facilitator as Record<string, unknown> | null;
  const terms = b.terms as Record<string, unknown> | null;
  const termsVersion = str(b.termsVersion);
  if (!validInvite(code) || !f || !validFarmerId(str(f.id)) || !termsVersion || !terms) return null;
  const en = str(terms.en);
  const fil = str(terms.fil);
  // Without terms to read there is nothing to agree to.
  if (!en && !fil) return null;
  const decisions: Decision[] = [];
  for (const d of Array.isArray(b.decisions) ? (b.decisions as Record<string, unknown>[]) : []) {
    const id = str(d?.id);
    const dEn = str(d?.en);
    const dFil = str(d?.fil);
    if (!id || (!dEn && !dFil)) continue;
    decisions.push({ id, required: d.required === true, whenCommunity: d.requiredWhen === "tribe_or_domain", en: dEn || dFil, fil: dFil || dEn });
  }
  if (!decisions.length) return null;
  const event = b.event as Record<string, unknown> | null;
  const photo = b.photo as Record<string, unknown> | null;
  return {
    code,
    kind: b.kind === "event" ? "event" : "personal",
    event: b.kind === "event" && event && str(event.label) ? { label: str(event.label), place: str(event.place) || null } : null,
    facilitator: { id: str(f.id), name: str(f.name), role: f.role === "ambassador" ? "ambassador" : "facilitator", place: str(f.place) || null },
    operator: str(b.operator),
    termsVersion,
    terms: { en: en || fil, fil: fil || en },
    decisions,
    photo: { width: whole(photo?.width, 512), height: whole(photo?.height, 640), maxBytes: whole(photo?.maxBytes, 1500000) },
  };
}

export const CODE_REFUSALS = ["code_unknown", "code_closed", "code_expired", "code_full", "helper_inactive"] as const;
export type CodeRefusal = (typeof CODE_REFUSALS)[number];
/** Why the back office turned a code down. Anything it did not name is "could not check, try again". */
export function codeRefusal(body: unknown): CodeRefusal | "server_error" {
  const reason = (body as { reason?: unknown } | null)?.reason;
  return CODE_REFUSALS.find((r) => r === reason) ?? "server_error";
}

/** The eight Mangyan tribes of Mindoro, as BST writes them. A tribe member picks one; none is typed. */
export const MINDORO_TRIBES = ["Alangan", "Bangon", "Buhid", "Hanunoo", "Iraya", "Ratagnon", "Tadyawan", "Tau-Buid"] as const;
export type Tribe = (typeof MINDORO_TRIBES)[number];
/** Whether the person joins as a member of a tribe or as a farmer on their own. */
export type FarmerKind = "tribe" | "individual";
/** A tribe member's land: with a title of its own, or inside the tribe's ancestral domain. */
export type Land = "titled" | "ancestral";

/** What the person says about themselves. It lives on the screen only and is never kept on the phone. */
export interface Details {
  fullName: string;
  phone: string;
  email: string;
  kind: FarmerKind | null;
  tribe: Tribe | null;
  land: Land | null;
}
export const emptyDetails: Details = { fullName: "", phone: "", email: "", kind: null, tribe: null, land: null };

/**
 * The first question still open: tribe member or individual farmer, then, for a tribe member only, which tribe
 * and which land. Null once all that applies is answered. An individual farmer is asked neither.
 */
export function whoMissing(d: Pick<Details, "kind" | "tribe" | "land">): "kind" | "tribe" | "land" | null {
  if (!d.kind) return "kind";
  if (d.kind === "individual") return null;
  if (!d.tribe || !MINDORO_TRIBES.includes(d.tribe)) return "tribe";
  return d.land ? null : "land";
}
/** The tribe that is sent: only a tribe member's. An answer left over from before they said "individual" is dropped. */
function tribeOf(d: Details): Tribe | null {
  return d.kind === "tribe" && d.tribe && MINDORO_TRIBES.includes(d.tribe) ? d.tribe : null;
}

const tidy = (s: string) => s.trim().replace(/\s+/g, " ");

/** The typed fields that cannot be sent as they are. Name and phone number are needed; the email may stay empty. */
export function detailsProblems(d: Details): (keyof Details)[] {
  const wrong: (keyof Details)[] = [];
  const name = tidy(d.fullName);
  if (name.length < 2 || name.length > 120) wrong.push("fullName");
  const phone = d.phone.trim();
  const digits = phone.replace(/\D/g, "").length;
  // Spaces, dashes, brackets and a leading + are how people write a phone number.
  if (!/^\+?[\d\s()-]+$/.test(phone) || digits < 7 || digits > 15) wrong.push("phone");
  const email = d.email.trim();
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) wrong.push("email");
  return wrong;
}

/** The person joins as a tribe member: only then is the community box asked for. */
export function hasCommunity(d: Details): boolean {
  return tribeOf(d) != null;
}
/** The boxes this person is shown. */
export function shownDecisions(decisions: Decision[], d: Details): Decision[] {
  return decisions.filter((x) => !x.whenCommunity || hasCommunity(d));
}
/** The boxes that must be ticked and are not. Every box starts empty; nothing is ticked for the person. */
export function missingConsents(decisions: Decision[], ticked: string[], d: Details): string[] {
  return shownDecisions(decisions, d)
    .filter((x) => (x.required || x.whenCommunity) && !ticked.includes(x.id))
    .map((x) => x.id);
}

/** A registration can be sent only with internet, a photo, the questions answered, good details and every needed box ticked. */
export function canSubmit(input: { online: boolean; photo: string | null; invite: Invite; ticked: string[]; details: Details }): boolean {
  return input.online && Boolean(input.photo) && !whoMissing(input.details) && !detailsProblems(input.details).length
    && !missingConsents(input.invite.decisions, input.ticked, input.details).length;
}

/** The phone's clock with its distance from world time, as in 2026-12-27T08:00:00+08:00. */
export function clientTime(at: Date): string {
  const two = (n: number) => String(Math.trunc(Math.abs(n))).padStart(2, "0");
  const off = -at.getTimezoneOffset();
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}T${two(at.getHours())}:${two(at.getMinutes())}:${two(at.getSeconds())}${off < 0 ? "-" : "+"}${two(off / 60)}:${two(off % 60)}`;
}

/**
 * What is sent to register one person. Empty optional fields are left out; only boxes the person was shown and ticked go along.
 * A tribe member's tribe is one of the eight names; land in the ancestral domain is sent as that tribe's domain.
 */
export function registerBody(input: { requestId: string; invite: Invite; details: Details; locale: Locale; ticked: string[]; photo: string; at: Date }) {
  const d = input.details;
  const shown = shownDecisions(input.invite.decisions, d).map((x) => x.id);
  const tribe = tribeOf(d);
  return {
    requestId: input.requestId,
    code: input.invite.code,
    fullName: tidy(d.fullName),
    phone: d.phone.trim(),
    email: d.email.trim() || undefined,
    farmerType: tribe ? ("tribe_member" as const) : ("individual" as const),
    tribe: tribe ?? undefined,
    landTenure: tribe ? (d.land === "ancestral" ? ("ancestral_domain" as const) : ("titled" as const)) : undefined,
    ancestralDomain: tribe && d.land === "ancestral" ? `${tribe} ancestral domain` : undefined,
    locale: input.locale,
    termsVersion: input.invite.termsVersion,
    consents: shown.filter((id) => input.ticked.includes(id)),
    photo: input.photo,
    clientTime: clientTime(input.at),
  };
}

export interface Registered {
  farmerId: string;
  name: string;
  facilitator: { id: string; name: string } | null;
}
/** The back office's "this person is registered": only an answer that carries a BST ID counts. */
export function registerAnswer(body: unknown): Registered | null {
  const b = body as Record<string, unknown> | null;
  if (!b || b.ok !== true) return null;
  const farmerId = str(b.farmerId);
  if (!validFarmerId(farmerId)) return null;
  const f = b.facilitator as Record<string, unknown> | null;
  return { farmerId, name: str(b.name), facilitator: f && validFarmerId(str(f.id)) ? { id: str(f.id), name: str(f.name) } : null };
}

export type RegisterRefusal =
  | { reason: CodeRefusal | "server_error" | "photo_required" | "photo_invalid" | "photo_too_large" | "terms_outdated" }
  | { reason: "invalid" | "consent_required"; field: string };
/** Why a registration was turned down, in the back office's own words. */
export function registerRefusal(body: unknown): RegisterRefusal {
  const b = body as { reason?: unknown; field?: unknown } | null;
  const reason = b?.reason;
  if (reason === "invalid" || reason === "consent_required") return { reason, field: str(b?.field) };
  if (reason === "photo_required" || reason === "photo_invalid" || reason === "photo_too_large" || reason === "terms_outdated") return { reason };
  return { reason: codeRefusal(body) };
}

/** The largest upright rectangle of the wanted shape (4 wide, 5 high) that fits a picture, taken from its middle. */
export function cropBox(width: number, height: number, ratioW = 4, ratioH = 5) {
  const wide = width * ratioH > height * ratioW;
  const w = wide ? Math.floor((height * ratioW) / ratioH) : width;
  const h = wide ? height : Math.floor((width * ratioH) / ratioW);
  return { originX: Math.floor((width - w) / 2), originY: Math.floor((height - h) / 2), width: w, height: h };
}

/** How many bytes a picture written as base64 text holds. */
export function base64Bytes(text: string): number {
  const data = text.slice(text.indexOf(",") + 1);
  const pad = data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0;
  return Math.floor((data.length * 3) / 4) - pad;
}
