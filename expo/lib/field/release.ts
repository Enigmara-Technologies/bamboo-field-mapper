import type { Decision, Locale } from "./invite";
import type { Role } from "./types";

/** The newest app the back office offers for download. */
export interface AppInfo {
  version: string;
  /** Where the phone downloads the new app from. Always an https address. */
  url: string;
  /** The most important changes, one short line each. */
  notes: { en: string[]; fil: string[] };
}

/** What the back office says about the signed-in person when the app asks. */
export interface Account {
  role: Role;
  /** The terms this person must have agreed to, and whether they have. */
  terms: { version: string; accepted: boolean } | null;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const parts = (v: string) => v.split(".").map((p) => parseInt(p, 10));

/** A version is two or three numbers: 1.2 or 1.2.3. */
export function validVersion(v: string): boolean {
  return /^\d{1,4}(\.\d{1,4}){1,2}$/.test(v);
}

/** Below zero: a is older than b. Above zero: newer. Zero: the same. Something that is not a version counts as the same. */
export function compareVersions(a: string, b: string): number {
  if (!validVersion(a) || !validVersion(b)) return 0;
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < 3; i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

function lines(v: unknown): string[] {
  const raw = Array.isArray(v) ? v : typeof v === "string" ? v.split("\n") : [];
  return raw.map((l) => str(l).replace(/^[-•*]\s*/, "").slice(0, 200)).filter(Boolean).slice(0, 6);
}

/** The app the back office offers, when it names a version and a safe address to get it from. */
export function parseApp(value: unknown): AppInfo | null {
  const v = value as Record<string, unknown> | null;
  if (!v || typeof v !== "object") return null;
  const version = str(v.version);
  const url = str(v.url);
  if (!validVersion(version) || !/^https:\/\/[^\s]+$/i.test(url)) return null;
  const notes = v.notes as Record<string, unknown> | null;
  const en = lines(notes?.en);
  const fil = lines(notes?.fil);
  return { version, url, notes: { en: en.length ? en : fil, fil: fil.length ? fil : en } };
}

const ROLES: Role[] = ["user", "farmer", "facilitator", "ambassador"];

/** What the back office says about this exact person. Anything about someone else is ignored. */
export function parseAccount(value: unknown, farmerId: string): Account | null {
  const v = value as Record<string, unknown> | null;
  if (!v || typeof v !== "object" || v.farmerId !== farmerId) return null;
  const role = ROLES.find((r) => r === v.role);
  if (!role) return null;
  const t = v.terms as Record<string, unknown> | null;
  const version = str(t?.version);
  return { role, terms: version && typeof t?.accepted === "boolean" ? { version, accepted: t.accepted } : null };
}

export const UPDATE_SNOOZE_MS = 24 * 60 * 60 * 1000;

/**
 * Tell the person about a newer app? Yes when the back office offers a newer one than is installed,
 * unless they said "later" for that same version less than a day ago.
 */
export function updateDue(
  info: AppInfo | null | undefined, installed: string, snooze: { version: string; at: number } | null | undefined, now: number,
): boolean {
  if (!info || compareVersions(info.version, installed) <= 0) return false;
  if (snooze && snooze.version === info.version && now - snooze.at < UPDATE_SNOOZE_MS && now >= snooze.at) return false;
  return true;
}

/**
 * Show "what is new" once after the app was updated: the phone remembers the last version it showed it for.
 * A phone that never noted one but already had people on it was updated from an older app.
 */
export function whatsNewDue(seen: string | undefined, installed: string, hadPeople: boolean): boolean {
  if (!validVersion(installed)) return false;
  if (seen == null) return hadPeople;
  return compareVersions(installed, seen) > 0;
}

/** The terms a person is asked to agree to again. */
export interface TermsDoc {
  version: string;
  operator: string;
  terms: { en: string; fil: string };
  decisions: Decision[];
}

/**
 * The back office's answer to "which terms apply to this person". "accepted": they already agreed to the current ones.
 * Null: the answer is about someone else or cannot be understood.
 */
export function parseTerms(body: unknown, farmerId: string): TermsDoc | "accepted" | null {
  const b = body as Record<string, unknown> | null;
  if (!b || b.ok !== true || b.farmerId !== farmerId) return null;
  if (b.accepted === true) return "accepted";
  const version = str(b.termsVersion);
  const terms = b.terms as Record<string, unknown> | null;
  const en = str(terms?.en);
  const fil = str(terms?.fil);
  // Without terms to read there is nothing to agree to.
  if (!version || (!en && !fil)) return null;
  const decisions: Decision[] = [];
  for (const d of Array.isArray(b.decisions) ? (b.decisions as Record<string, unknown>[]) : []) {
    const id = str(d?.id);
    const dEn = str(d?.en);
    const dFil = str(d?.fil);
    if (!id || (!dEn && !dFil)) continue;
    decisions.push({ id, required: d.required === true, whenCommunity: false, en: dEn || dFil, fil: dFil || dEn });
  }
  // Agreeing always takes at least one box the person ticks themselves.
  if (!decisions.some((d) => d.required)) return null;
  return { version, operator: str(b.operator), terms: { en: en || fil, fil: fil || en }, decisions };
}

/** Every box that must be ticked is ticked. */
export function canAgree(doc: TermsDoc, ticked: string[]): boolean {
  return doc.decisions.every((d) => !d.required || ticked.includes(d.id));
}

export function agreeBody(input: { farmerId: string; doc: TermsDoc; ticked: string[]; locale: Locale; requestId: string; clientTime: string; appVersion: string }) {
  const known = new Set(input.doc.decisions.map((d) => d.id));
  return {
    farmerId: input.farmerId, termsVersion: input.doc.version, consents: input.ticked.filter((id) => known.has(id)),
    locale: input.locale, requestId: input.requestId, clientTime: input.clientTime, appVersion: input.appVersion,
  };
}

/** The agreement counts only when the back office confirms it for this person and this version. */
export function agreeAnswer(body: unknown, farmerId: string, version: string): boolean {
  const b = body as Record<string, unknown> | null;
  return !!b && b.ok === true && b.farmerId === farmerId && b.termsVersion === version;
}

/** Whether a person is held at the terms: the back office said they have not agreed to the current ones. */
export function termsDueFor(account: Account | null): string | null | undefined {
  if (!account || !account.terms) return undefined;
  return account.terms.accepted ? null : account.terms.version;
}

export type Tile = "codes" | "people" | "incentives" | "facilitators" | "badge" | "vault" | "land" | "plots" | "saved" | "handover" | "dashboard" | "settings" | "admin" | "account";

/**
 * What each role finds on the main menu, most used first. Everyone opens on it after signing in, farmers included,
 * and every other page leads back to it. Someone whose role the phone does not know yet gets the farmer's menu.
 * Recording land is for farmers, Facilitators and Ambassadors only: a BST member who is none of these gets no land tools.
 * The badge and the file vault belong to a BST account, so farmers, who have none, do not get them.
 * "handover": a Facilitator or Ambassador lets a farmer or tribe member sign in and record on this phone.
 * "admin": BST's admin statistics, only for an account the back office itself confirmed as admin ("admin").
 * "account": a BST member who has not signed in with email and password yet ("out") finds the way to do so;
 * farmers have no such account and never see either.
 */
export function homeTiles(role: Role | undefined, account?: "out" | "in" | "admin"): Tile[] {
  const admin: Tile[] = account === "admin" ? ["admin"] : [];
  if (role === "ambassador") return ["codes", "people", "facilitators", "incentives", "badge", "vault", ...admin, "land", "plots", "saved", "handover", "dashboard", "settings"];
  if (role === "facilitator") return ["codes", "people", "incentives", "badge", "vault", ...admin, "land", "plots", "saved", "handover", "dashboard", "settings"];
  if (role === "user") return [...admin, "dashboard", ...(account === "out" ? (["account"] as Tile[]) : []), "settings"];
  return ["land", "plots", "saved", "settings"];
}

/**
 * Agreeing to terms on the phone: a farmer's ID is enough; everyone else has a BST account and must show it is theirs.
 * A role the phone does not know yet counts as a farmer.
 */
export function agreeNeedsAccount(role: Role | undefined): boolean {
  return role === "facilitator" || role === "ambassador" || role === "user";
}

/** Whether this role may record land at all. A role the phone does not know yet counts as a farmer. */
export function mayRecordLand(role: Role | undefined): boolean {
  return role !== "user";
}

/**
 * The lowest Android versionCode a version may be released with: 1.2.3 gives 10203. A phone installs an update
 * only when this number did not go down, so it must rise with the version.
 */
export function versionCodeFor(version: string): number {
  const [a = 0, b = 0, c = 0] = parts(version);
  return a * 10000 + b * 100 + c;
}
