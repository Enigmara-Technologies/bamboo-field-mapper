import { MINDORO_TRIBES } from "./invite";
import { validFarmerId } from "./rules";

/**
 * What BST's admins see in the app: figures across the whole field network and their own phone alerts.
 * Everything here is worked out from the back office's answers; nothing is kept on the phone.
 */
type Raw = Record<string, unknown> | null | undefined;
const obj = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.map(obj) : []);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export interface Clumps {
  registered: number;
  approved: number;
  pending: number;
  rejected: number;
}
const clumps = (v: unknown): Clumps => {
  const c = obj(v);
  return { registered: num(c?.registered), approved: num(c?.approved), pending: num(c?.pending), rejected: num(c?.rejected) };
};

export interface Recent {
  registrations: number;
  plots: number;
  clumps: number;
}
const recent = (v: unknown): Recent => {
  const r = obj(v);
  return { registrations: num(r?.registrations), plots: num(r?.plots), clumps: num(r?.clumps) };
};

export interface HelperStat {
  id: string;
  name: string | null;
  role: "ambassador" | "facilitator";
  status: string;
  place: string | null;
  ambassadorId: string | null;
  activeCodes: number;
  farmers: number;
  farmersInPeriod: number;
  farmersWithLand: number;
  plots: number;
  areaM2: number;
  clumps: Clumps;
  lastRegistrationAt: string | null;
  lastActivityAt: string | null;
  inactive: boolean;
}

export interface Overview {
  generatedAt: string | null;
  inactiveDays: number;
  waitingDays: number;
  totals: {
    ambassadors: number; facilitators: number; farmers: number; farmersWithLand: number; farmersWithoutHelper: number;
    plots: number; areaM2: number; clumps: Clumps; temporaryIds: number; inactiveHelpers: number;
  };
  recent: { today: Recent; days7: Recent; days30: Recent };
  period: (Recent & { from: string | null; to: string | null }) | null;
  waiting: { clumps: number; clumpsOverdue: number; plots: number; plotsOverdue: number };
  helpers: HelperStat[];
}

/** The back office's figures for the whole network. Null: the answer cannot be understood. */
export function parseOverview(body: unknown): Overview | null {
  const b = obj(body);
  const t = obj(b?.totals);
  if (!b || b.ok !== true || !t) return null;
  const helpers: HelperStat[] = [];
  const seen = new Set<string>();
  for (const h of list(b.helpers)) {
    const id = text(h?.id);
    if (!h || !id || seen.has(id) || (h.role !== "ambassador" && h.role !== "facilitator")) continue;
    seen.add(id);
    helpers.push({
      id, name: text(h.name), role: h.role, status: text(h.status) ?? "", place: text(h.place), ambassadorId: text(h.ambassadorId),
      activeCodes: num(h.activeCodes), farmers: num(h.farmers), farmersInPeriod: num(h.farmersInPeriod), farmersWithLand: num(h.farmersWithLand),
      plots: num(h.plots), areaM2: num(h.areaM2), clumps: clumps(h.clumps),
      lastRegistrationAt: text(h.lastRegistrationAt), lastActivityAt: text(h.lastActivityAt), inactive: h.inactive === true,
    });
  }
  const r = obj(b.recent);
  const p = obj(b.period);
  const w = obj(b.waiting);
  return {
    generatedAt: text(b.generatedAt), inactiveDays: num(b.inactiveDays) || 14, waitingDays: num(b.waitingDays) || 7,
    totals: {
      ambassadors: num(t.ambassadors), facilitators: num(t.facilitators), farmers: num(t.farmers), farmersWithLand: num(t.farmersWithLand),
      farmersWithoutHelper: num(t.farmersWithoutHelper), plots: num(t.plots), areaM2: num(t.areaM2), clumps: clumps(t.clumps),
      temporaryIds: num(t.temporaryIds), inactiveHelpers: num(t.inactiveHelpers),
    },
    recent: { today: recent(r?.today), days7: recent(r?.days7), days30: recent(r?.days30) },
    period: p ? { ...recent(p), from: text(p.from), to: text(p.to) } : null,
    waiting: { clumps: num(w?.clumps), clumpsOverdue: num(w?.clumpsOverdue), plots: num(w?.plots), plotsOverdue: num(w?.plotsOverdue) },
    helpers,
  };
}

/** Farmers who have registered land, as a share of all farmers. No farmers: 0. */
export function landRate(farmers: number, withLand: number): number {
  return farmers > 0 ? Math.min(1, withLand / farmers) : 0;
}
export const formatPercent = (share: number) => `${Math.round(share * 100)}%`;

export interface Sum {
  farmers: number;
  farmersWithLand: number;
  plots: number;
  areaM2: number;
  clumps: Clumps;
}
const sumOf = (rows: HelperStat[]): Sum => {
  const s: Sum = { farmers: 0, farmersWithLand: 0, plots: 0, areaM2: 0, clumps: { registered: 0, approved: 0, pending: 0, rejected: 0 } };
  for (const h of rows) {
    s.farmers += h.farmers;
    s.farmersWithLand += h.farmersWithLand;
    s.plots += h.plots;
    s.areaM2 += h.areaM2;
    s.clumps.registered += h.clumps.registered;
    s.clumps.approved += h.clumps.approved;
    s.clumps.pending += h.clumps.pending;
    s.clumps.rejected += h.clumps.rejected;
  }
  return s;
};

export interface Team {
  ambassador: HelperStat;
  facilitators: HelperStat[];
  /** The Ambassador's own registrations plus those of their Facilitators, each counted once. */
  total: Sum;
}
export interface Network {
  teams: Team[];
  /** Facilitators with no Ambassador, or whose Ambassador is not in the list. They are shown, never hidden. */
  unsupervised: HelperStat[];
}

/** Ambassadors with their Facilitators. A Facilitator whose Ambassador is missing is listed on its own. */
export function network(helpers: HelperStat[]): Network {
  const ambassadors = helpers.filter((h) => h.role === "ambassador");
  const ids = new Set(ambassadors.map((a) => a.id));
  const facilitators = helpers.filter((h) => h.role === "facilitator");
  const teams = ambassadors.map((ambassador) => {
    const own = facilitators.filter((f) => f.ambassadorId === ambassador.id);
    return { ambassador, facilitators: own, total: sumOf([ambassador, ...own]) };
  });
  teams.sort((a, b) => b.total.clumps.registered - a.total.clumps.registered || (a.ambassador.name ?? "").localeCompare(b.ambassador.name ?? ""));
  return { teams, unsupervised: facilitators.filter((f) => !f.ambassadorId || !ids.has(f.ambassadorId)) };
}

// ---- Dates: a day a person picks is a whole Philippine day (UTC+8).
const PH_MS = 8 * 60 * 60 * 1000;
const two = (n: number) => String(n).padStart(2, "0");

/** "2027-01-08" */
export function validDay(day: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
/** The calendar day a date picker shows, as the person sees it. */
export const dayOf = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const dayStart = (day: string, addDays = 0) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + addDays) - PH_MS).toISOString();
};

export interface Days {
  from?: string;
  to?: string;
}
/** From the first chosen day's midnight in the Philippines up to, but not including, midnight after the last one. */
export function dayRange(days: Days): { from?: string; to?: string } {
  const out: { from?: string; to?: string } = {};
  if (days.from && validDay(days.from)) out.from = dayStart(days.from);
  if (days.to && validDay(days.to)) out.to = dayStart(days.to, 1);
  return out;
}
/** A range is usable when its days are real and the first is not after the last. */
export function daysOk(days: Days): boolean {
  if (days.from && !validDay(days.from)) return false;
  if (days.to && !validDay(days.to)) return false;
  return !(days.from && days.to && days.from > days.to);
}

const MONTHS = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  fil: ["Ene", "Peb", "Mar", "Abr", "May", "Hun", "Hul", "Ago", "Set", "Okt", "Nob", "Dis"],
};
/** "8 Jan 2027, 14:05" in Philippine time, the same on every phone. Without `time`: the day only. */
export function formatWhen(iso: string | null, language: "en" | "fil" = "en", time = true): string {
  const ms = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms + PH_MS);
  const day = `${d.getUTCDate()} ${MONTHS[language][d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  return time ? `${day}, ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}` : day;
}

// ---- Lists
const query = (parts: Record<string, string | number | undefined>) =>
  Object.entries(parts).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join("&");
const pageSize = (n: number) => Math.min(200, Math.max(1, Math.floor(n) || 50));
const search80 = (s: string | undefined) => (s ?? "").trim().slice(0, 80);

export interface FarmerFilter extends Days {
  /** A helper's BST ID, or "none" for farmers nobody supports. */
  helper?: string;
  search?: string;
  farmerType?: "tribe_member" | "individual";
  tribe?: string;
  landTenure?: "titled" | "ancestral_domain";
}

/** How many of the filters a person set, not counting the search words. */
export function filterCount(f: FarmerFilter): number {
  return [f.helper, f.farmerType, f.tribe, f.landTenure, f.from || f.to].filter(Boolean).length;
}

export function overviewQuery(days: Days = {}): string {
  return query({ view: "overview", ...dayRange(days) });
}
export function farmersQuery(f: FarmerFilter, limit: number, offset: number): string {
  const helper = f.helper === "none" ? "none" : f.helper && validFarmerId(f.helper) ? f.helper : undefined;
  return query({
    view: "farmers", helper, search: search80(f.search),
    farmerType: f.farmerType === "tribe_member" || f.farmerType === "individual" ? f.farmerType : undefined,
    tribe: f.tribe && (MINDORO_TRIBES as readonly string[]).includes(f.tribe) ? f.tribe : undefined,
    landTenure: f.landTenure === "titled" || f.landTenure === "ancestral_domain" ? f.landTenure : undefined,
    ...dayRange(f), limit: pageSize(limit), offset: Math.max(0, Math.floor(offset) || 0),
  });
}
export const farmerQuery = (id: string) => query({ view: "farmer", id });
export const membersQuery = (search: string, limit: number, offset: number) =>
  query({ view: "members", search: search80(search), limit: pageSize(limit), offset: Math.max(0, Math.floor(offset) || 0) });
export const activityQuery = (limit: number, before?: number) => query({ view: "activity", limit: pageSize(limit), before });

export interface FarmerRow {
  id: string;
  name: string | null;
  registeredAt: string | null;
  source: "invite_code" | "helper_link" | "none";
  code: string | null;
  codeLabel: string | null;
  farmerType: string | null;
  tribe: string | null;
  landTenure: string | null;
  withdrawn: boolean;
  helperId: string | null;
  helperName: string | null;
  ambassadorName: string | null;
  plots: number;
  areaM2: number;
  clumps: Clumps;
  lastActivityAt: string | null;
}
export interface Got<T> {
  total: number;
  rows: T[];
  /** How many rows the back office sent, also ones the phone could not read: the next page starts after them. */
  received: number;
}
export function parseFarmers(body: unknown): Got<FarmerRow> | null {
  const b = obj(body);
  if (!b || b.ok !== true || !Array.isArray(b.rows)) return null;
  const rows: FarmerRow[] = [];
  for (const r of list(b.rows)) {
    const id = text(r?.id);
    if (!r || !id) continue;
    rows.push({
      id, name: text(r.name), registeredAt: text(r.registeredAt),
      source: r.source === "invite_code" || r.source === "helper_link" ? r.source : "none",
      code: text(r.code), codeLabel: text(r.codeLabel), farmerType: text(r.farmerType), tribe: text(r.tribe), landTenure: text(r.landTenure),
      withdrawn: r.withdrawn === true, helperId: text(r.helperId), helperName: text(r.helperName), ambassadorName: text(r.ambassadorName),
      plots: num(r.plots), areaM2: num(r.areaM2), clumps: clumps(r.clumps), lastActivityAt: text(r.lastActivityAt),
    });
  }
  return { total: num(b.total), rows, received: b.rows.length };
}

export interface MemberRow {
  id: string;
  name: string | null;
  role: string;
  registeredAt: string | null;
  inviterId: string | null;
  inviterName: string | null;
  ambassadorId: string | null;
  ambassadorName: string | null;
}
export function parseMembers(body: unknown): Got<MemberRow> | null {
  const b = obj(body);
  if (!b || b.ok !== true || !Array.isArray(b.rows)) return null;
  const rows: MemberRow[] = [];
  for (const r of list(b.rows)) {
    const id = text(r?.id);
    if (!r || !id) continue;
    rows.push({
      id, name: text(r.name), role: text(r.role) ?? "", registeredAt: text(r.registeredAt), inviterId: text(r.inviterId), inviterName: text(r.inviterName),
      ambassadorId: text(r.ambassadorId), ambassadorName: text(r.ambassadorName),
    });
  }
  return { total: num(b.total), rows, received: b.rows.length };
}

/** A list that is read page by page. `offset` counts what the back office has sent so far. */
export interface Paged<T> {
  rows: T[];
  total: number;
  offset: number;
  done: boolean;
}
export const emptyPage = <T>(): Paged<T> => ({ rows: [], total: 0, offset: 0, done: false });

/**
 * Add a page to a list. The next page starts after what was actually received, never after a fixed page size,
 * so a short page loses nothing. The list is complete at the total or at a page with nothing in it.
 */
export function addPage<T extends { id: string }>(prev: Paged<T>, got: Got<T>): Paged<T> {
  const { received } = got;
  const known = new Set(prev.rows.map((r) => r.id));
  const rows = [...prev.rows, ...got.rows.filter((r) => !known.has(r.id))];
  const offset = prev.offset + received;
  return { rows, total: got.total, offset, done: received === 0 || offset >= got.total };
}

export interface PlotStat {
  plotNumber: number;
  revision: number;
  areaM2: number;
  clumps: number;
  status: string;
  drawnAt: string | null;
  receivedAt: string | null;
  changedAt: string | null;
}
export interface FarmerDetail {
  id: string;
  name: string | null;
  plots: PlotStat[];
  singleClumps: Clumps & { firstAt: string | null; lastAt: string | null };
}
export function parseFarmer(body: unknown, id: string): FarmerDetail | null {
  const b = obj(body);
  if (!b || b.ok !== true || b.id !== id) return null;
  const s = obj(b.singleClumps);
  return {
    id, name: text(b.name),
    plots: list(b.plots).filter((p) => p != null).map((p) => ({
      plotNumber: num(p!.plotNumber), revision: num(p!.revision), areaM2: num(p!.areaM2), clumps: num(p!.clumps), status: text(p!.status) ?? "",
      drawnAt: text(p!.drawnAt), receivedAt: text(p!.receivedAt), changedAt: text(p!.changedAt),
    })),
    singleClumps: { ...clumps(s), firstAt: text(s?.firstAt), lastAt: text(s?.lastAt) },
  };
}

export type EventKind = "registration" | "plot" | "plot_changed" | "clump" | "fraud";
export interface ActivityEvent {
  id: number;
  kind: EventKind;
  quantity: number;
  at: string | null;
  farmerId: string | null;
  farmerName: string | null;
  personRole: string;
  helperId: string | null;
  helperName: string | null;
  code: string | null;
  plotNumber: number | null;
  areaM2: number | null;
  clumps: number | null;
}
const KINDS: EventKind[] = ["registration", "plot", "plot_changed", "clump", "fraud"];
const maybe = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
export function parseActivity(body: unknown): { events: ActivityEvent[]; received: number } | null {
  const b = obj(body);
  if (!b || b.ok !== true || !Array.isArray(b.events)) return null;
  const events: ActivityEvent[] = [];
  for (const e of list(b.events)) {
    const kind = KINDS.find((k) => k === e?.kind);
    if (!e || !kind || typeof e.id !== "number") continue;
    events.push({
      id: e.id, kind, quantity: num(e.quantity), at: text(e.at), farmerId: text(e.farmerId), farmerName: text(e.farmerName), personRole: text(e.personRole) ?? "",
      helperId: text(e.helperId), helperName: text(e.helperName), code: text(e.code), plotNumber: maybe(e.plotNumber), areaM2: maybe(e.areaM2), clumps: maybe(e.clumps),
    });
  }
  return { events, received: b.events.length };
}
/** Older events are asked for with the id of the last one received. */
export function addEvents(prev: { events: ActivityEvent[]; done: boolean }, got: { events: ActivityEvent[]; received: number }) {
  const known = new Set(prev.events.map((e) => e.id));
  return { events: [...prev.events, ...got.events.filter((e) => !known.has(e.id))], done: got.received === 0 };
}
export const oldestId = (events: ActivityEvent[]) => (events.length ? Math.min(...events.map((e) => e.id)) : undefined);

/** A registration is a farmer's, unless the back office says it was a team member's. */
export function eventTitle(e: ActivityEvent): "aEvFarmer" | "aEvFacilitator" | "aEvAmbassador" | "aEvMember" | "aEvPlot" | "aEvPlotChanged" | "aEvClump" | "aEvFraud" {
  if (e.kind === "plot") return "aEvPlot";
  if (e.kind === "plot_changed") return "aEvPlotChanged";
  if (e.kind === "clump") return "aEvClump";
  if (e.kind === "fraud") return "aEvFraud";
  if (e.personRole === "farmer" || !e.personRole) return "aEvFarmer";
  return e.personRole === "facilitator" ? "aEvFacilitator" : e.personRole === "ambassador" ? "aEvAmbassador" : "aEvMember";
}

/** How a plot's or clump's state reads. "pending" is waiting for BST's inspection. */
export function statusKey(status: string): "aStWaiting" | "aStApproved" | "aStRejected" | null {
  return status === "pending" ? "aStWaiting" : status === "approved" ? "aStApproved" : status === "rejected" ? "aStRejected" : null;
}
/** Older apps did not ask: that reads "Not recorded (older app)", never as a guess. */
export function typeKey(v: string | null): "regWhoTribe" | "regWhoIndividual" | "aNotRecorded" {
  return v === "tribe_member" ? "regWhoTribe" : v === "individual" ? "regWhoIndividual" : "aNotRecorded";
}
export function tenureKey(v: string | null): "aLandTitled" | "aLandAncestral" | "aNotRecorded" {
  return v === "titled" ? "aLandTitled" : v === "ancestral_domain" ? "aLandAncestral" : "aNotRecorded";
}

// ---- Access
export type AdminProblem = "offline" | "ended" | "not_admin" | "invalid" | "unknown" | "failed";
/** What a refusal from the back office means. Null: the answer is good. */
export function refusal(status: number, body: unknown): AdminProblem | null {
  if (status === 200 && obj(body)?.ok === true) return null;
  if (status === 401) return "ended";
  if (status === 403) return "not_admin";
  if (status === 400) return "invalid";
  if (status === 404) return "unknown";
  return "failed";
}
/** Only the back office's own "yes" for the signed-in account opens the admin pages. */
export function isAdminAnswer(status: number, body: unknown): boolean {
  const b = obj(body);
  return status === 200 && b?.ok === true && b.admin === true;
}

// ---- Phone alerts
export interface PushState {
  enabled: boolean;
  mode: "instant" | "digest";
  registrations: boolean;
  plots: boolean;
  clumps: boolean;
  fraud: boolean;
  /** False: BST has not linked its alert service on the website yet, so nothing is delivered. */
  configured: boolean;
  devices: { platform: string; appVersion: string | null; lastSeenAt: string | null }[];
}
export function parsePush(body: unknown): PushState | null {
  const b = obj(body);
  if (!b || b.ok !== true) return null;
  return {
    enabled: b.enabled === true, mode: b.mode === "digest" ? "digest" : "instant", registrations: b.registrations === true, plots: b.plots === true,
    clumps: b.clumps === true, fraud: b.fraud === true, configured: b.configured === true,
    devices: list(b.devices).filter((d) => d != null).map((d) => ({ platform: text(d!.platform) ?? "", appVersion: text(d!.appVersion), lastSeenAt: text(d!.lastSeenAt) })),
  };
}

export type Prefs = Pick<PushState, "enabled" | "mode" | "registrations" | "plots" | "clumps" | "fraud">;
const PREFS = ["enabled", "mode", "registrations", "plots", "clumps", "fraud"] as const;
/** Only what changed is sent. Null: nothing changed, so nothing is sent. */
export function prefsChange(now: Prefs, next: Partial<Prefs>): Partial<Prefs> | null {
  const out: Record<string, unknown> = {};
  for (const k of PREFS) if (next[k] !== undefined && next[k] !== now[k]) out[k] = next[k];
  return Object.keys(out).length ? (out as Partial<Prefs>) : null;
}

/** A test counts as delivered only when at least one phone got it. */
export function testOutcome(status: number, body: unknown): "sent" | "not_configured" | "no_device" | "none" | AdminProblem {
  const b = obj(body);
  if (status === 409) return b?.reason === "not_configured" ? "not_configured" : b?.reason === "no_device" ? "no_device" : "failed";
  const bad = refusal(status, body);
  if (bad) return bad;
  return num(b?.sent) > 0 ? "sent" : "none";
}

/** An alert the back office sent for BST's admins. */
export function isAdminAlert(data: unknown): boolean {
  return obj(data)?.screen === "admin-statistics";
}
/** An admin alert is shown only while an admin is signed in on this phone; every other notice as before. */
export function mayShowAlert(data: unknown, session: { signedIn: boolean; admin: boolean | null }): boolean {
  return !isAdminAlert(data) || (session.signedIn && session.admin === true);
}

/**
 * What to do when the phone's delivery token is looked at again. Nothing is registered on a phone whose admin never
 * switched alerts on here (`stored` is null). A changed token is registered and the old one taken back.
 */
export function tokenPlan(stored: string | null, device: string | null): { register: string | null; remove: string | null } {
  if (!stored || !device) return { register: null, remove: null };
  return { register: device, remove: stored !== device ? stored : null };
}

/**
 * When the admin leaves: with the back office's confirmation the phone forgets its token. Without it (no internet,
 * or the sign-in already ended) the token is marked as left behind: the phone must be taken off the list later and
 * the token may never go to the next person's account.
 */
export function leavePlan(stored: string | null, removed: boolean): "nothing" | "forget" | "leftBehind" {
  if (!stored) return "nothing";
  return removed ? "forget" : "leftBehind";
}
