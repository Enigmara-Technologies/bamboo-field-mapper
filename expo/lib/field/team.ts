import type { Locale } from "./invite";

/**
 * BST's own invitation for a new Facilitator or Ambassador. It is a link the BST admin sends, not a 6-character
 * invite code: those are given out by Facilitators and Ambassadors and register farmers.
 */
const TOKEN = /^[a-f0-9]{64}$/;

/** The invitation in a pasted link, an opened link or a scanned QR code: its `token` or `invite` value, or the 64 characters alone. */
export function teamTokenFromScan(text: string): string | null {
  const raw = text.trim();
  const tries: string[] = [];
  const query = /[?&](?:token|invite)=([^&#]*)/i.exec(raw);
  if (query) tries.push(query[1]);
  tries.push(raw);
  for (const part of tries) {
    let plain = part;
    try {
      plain = decodeURIComponent(part);
    } catch {
      // Used as it is.
    }
    const token = plain.trim().toLowerCase();
    if (TOKEN.test(token)) return token;
  }
  return null;
}

export type TeamRole = "facilitator" | "ambassador";

/** What BST decided for the person it invited. None of it can be changed on the phone. */
export interface TeamInvite {
  role: TeamRole;
  country: string;
  countryName: string;
  /** The areas BST assigned, as it wrote them. */
  areas: string[];
  language: Locale;
  /** The Ambassador a new Facilitator will work with. */
  ambassadorName: string | null;
  /** The invitation was made for one email address. */
  emailLocked: boolean;
  teamName: string | null;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** The back office's answer to "is this invitation good?", when it names a role the phone knows. */
export function parseTeamInvite(body: unknown): TeamInvite | null {
  const b = body as Record<string, unknown> | null;
  if (!b || typeof b !== "object") return null;
  const role = b.role === "facilitator" || b.role === "ambassador" ? b.role : null;
  const country = str(b.country);
  if (!role || !country) return null;
  return {
    role, country, countryName: str(b.country_name) || country,
    areas: str(b.province).split(";").map((a) => a.trim()).filter(Boolean),
    language: b.default_language === "fil" ? "fil" : "en",
    ambassadorName: str(b.ambassador_name) || null,
    emailLocked: b.email_locked === true,
    teamName: str(b.assigned_team_name) || null,
  };
}

/** BST gives every invitation in the Philippines its areas. One without them cannot be completed. */
export function inviteUsable(invite: TeamInvite): boolean {
  return invite.country !== "PH" || invite.areas.length > 0;
}

/** A Philippine mobile number the way the back office keeps it (+639XXXXXXXXX), or null. */
export function phMobile(value: string): string | null {
  const compact = value.trim().replace(/[\s()-]/g, "");
  if (/^09\d{9}$/.test(compact)) return `+63${compact.slice(1)}`;
  if (/^(?:\+63|63)9\d{9}$/.test(compact)) return compact.startsWith("+") ? compact : `+${compact}`;
  return null;
}

/** What the invited person types. It lives on the screen only and is never kept on the phone. */
export interface TeamDetails {
  fullName: string;
  email: string;
  phone: string;
  password: string;
}
export const emptyTeamDetails: TeamDetails = { fullName: "", email: "", phone: "", password: "" };

/** The fields that cannot be sent as they are. All four are needed. */
export function teamProblems(d: TeamDetails): (keyof TeamDetails)[] {
  const wrong: (keyof TeamDetails)[] = [];
  const name = d.fullName.trim();
  if (name.length < 2 || name.length > 120) wrong.push("fullName");
  if (!/^\S+@\S+\.\S+$/.test(d.email.trim()) || d.email.trim().length > 254) wrong.push("email");
  if (!phMobile(d.phone)) wrong.push("phone");
  if (d.password.length < 8 || d.password.length > 128) wrong.push("password");
  return wrong;
}

/** BST's own terms for Facilitators and Ambassadors, with BST's amounts written into them. */
export interface HelperTerms {
  version: string;
  text: { en: string; fil: string };
}
export function parseHelperTerms(body: unknown): HelperTerms | null {
  const b = body as Record<string, unknown> | null;
  if (!b || typeof b !== "object") return null;
  const version = str(b.facilitator_terms_version);
  const fill = (t: string) => t.split("{direct rate}").join(str(b.field_facilitator_rate_per_clump)).split("{supervision rate}").join(str(b.field_ambassador_rate_per_clump));
  const en = fill(str(b.facilitator_terms_en));
  const fil = fill(str(b.facilitator_terms_fil));
  // Without terms to read there is nothing to agree to.
  if (!version || (!en && !fil)) return null;
  return { version, text: { en: en || fil, fil: fil || en } };
}

/** Sending needs internet, a photo, good details and both boxes ticked by the person. */
export function canSubmitTeam(input: { online: boolean; photo: string | null; details: TeamDetails; consent: boolean; accepted: boolean; terms: HelperTerms | null }): boolean {
  return input.online && Boolean(input.photo) && input.terms != null && input.consent && input.accepted && !teamProblems(input.details).length;
}

/** What is sent to register the invited person. The role, country and areas are the invitation's and are not sent. */
export function teamBody(input: { token: string; details: TeamDetails; photo: string; terms: HelperTerms; locale: Locale }) {
  return {
    action: "register", token: input.token,
    name: input.details.fullName.trim().replace(/\s+/g, " "),
    email: input.details.email.trim().toLowerCase(),
    phone: phMobile(input.details.phone) ?? input.details.phone.trim(),
    password: input.details.password,
    photo: `data:image/jpeg;base64,${input.photo}`,
    consent: true,
    helper_terms_accepted: true, helper_terms_version: input.terms.version, helper_terms_language: input.locale,
  };
}

export type TeamRefusal = "gone" | "emailLocked" | "emailTaken" | "termsOutdated" | "phone" | "photo" | "failed";
/** Why the back office turned the registration down. It answers in sentences; anything it did not name is "try again". */
export function teamRefusal(status: number, body: unknown): TeamRefusal {
  const text = str((body as { error?: unknown } | null)?.error).toLowerCase();
  if (text.includes("incentive terms")) return "termsOutdated";
  if (text.includes("email address this invitation")) return "emailLocked";
  if (text.includes("already have an account")) return "emailTaken";
  if (text.includes("mobile number")) return "phone";
  if (text.includes("photo")) return "photo";
  if (status === 410 || status === 404) return "gone";
  return "failed";
}
