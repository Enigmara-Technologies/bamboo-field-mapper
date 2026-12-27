import { estimateEarnings, validCurrency, validFarmerId, validMonths } from "./rules";
import { normaliseInvite, validInvite } from "./invite";

/** Bamboo clumps as the back office counts them. */
export interface Clumps {
  registered: number;
  approved: number;
  /** Still waiting for BST's check. */
  pending: number;
  rejected: number;
}
export interface Totals {
  people: number;
  peopleWithLand: number;
  plots: number;
  areaM2: number;
  clumps: Clumps;
  /** Incentive recorded by the back office. The phone never works this out itself. */
  earned: number;
}
/** One person a helper registered. Name, ID and counts only: the back office sends nothing else. */
export interface Person {
  id: string;
  name: string;
  since: string | null;
  code: string;
  event: string | null;
  withdrawn: boolean;
  plots: number;
  areaM2: number;
  registered: number;
  approved: number;
  pending: number;
  rejected: number;
  earned: number;
}
export interface InviteCode {
  code: string;
  kind: "personal" | "event";
  label: string | null;
  place: string | null;
  expiresAt: string | null;
  maxUses: number | null;
  uses: number;
  active: boolean;
}
export interface Money {
  /** Recorded, not paid out yet. */
  accrued: number;
  paid: number;
}
/** A Facilitator an Ambassador looks after. */
export interface SubHelper {
  id: string;
  name: string;
  place: string | null;
  eligible: boolean;
  totals: Totals;
  people: Person[];
  supervisionEarned: number;
}
/** Everything a signed-in Facilitator or Ambassador sees. Kept in memory only, never written to the phone. */
export interface Dashboard {
  id: string;
  name: string;
  role: "facilitator" | "ambassador";
  /** False: the helper's codes do not work until they accept the helper terms on the website. */
  eligible: boolean;
  /** Null when the back office sent no amount: the phone never makes one up. */
  rates: { direct: number | null; supervision: number | null };
  currency: string;
  paymentMonths: number | null;
  codes: InviteCode[];
  direct: Totals;
  people: Person[];
  commission: { direct: Money; supervision: Money; accrued: number; paid: number; total: number; thisMonth: number };
  facilitators: SubHelper[] | null;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
const amount = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);
const rate = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
type Raw = Record<string, unknown> | null | undefined;

const clumps = (v: Raw): Clumps => ({ registered: count(v?.registered), approved: count(v?.approved), pending: count(v?.pending), rejected: count(v?.rejected) });
const totals = (v: Raw): Totals => ({
  people: count(v?.people), peopleWithLand: count(v?.peopleWithLand), plots: count(v?.plots), areaM2: amount(v?.areaM2),
  clumps: clumps(v?.clumps as Raw), earned: amount(v?.earned),
});
const money = (v: Raw): Money => ({ accrued: amount(v?.accrued), paid: amount(v?.paid) });

function people(v: unknown): Person[] {
  const list: Person[] = [];
  for (const p of Array.isArray(v) ? (v as Raw[]) : []) {
    const id = str(p?.id);
    if (!p || !id) continue;
    const event = p.event as Raw | string;
    list.push({
      id, name: str(p.name), since: str(p.since) || null, code: str(p.code),
      event: typeof event === "string" ? event.trim() || null : str(event?.label) || null,
      withdrawn: p.withdrawn === true, plots: count(p.plots), areaM2: amount(p.areaM2),
      registered: count(p.registered), approved: count(p.approved), pending: count(p.pending), rejected: count(p.rejected), earned: amount(p.earned),
    });
  }
  return list;
}

/** The back office's account of a signed-in helper. "not_helper": the account is no Facilitator or Ambassador. */
export function parseDashboard(body: unknown): Dashboard | "not_helper" | null {
  const b = body as Raw;
  if (!b) return null;
  if (b.ok === false && b.reason === "not_helper") return "not_helper";
  const id = str(b.id);
  if (b.ok !== true || !validFarmerId(id) || (b.role !== "facilitator" && b.role !== "ambassador")) return null;
  const codes: InviteCode[] = [];
  for (const c of Array.isArray(b.codes) ? (b.codes as Raw[]) : []) {
    const code = normaliseInvite(str(c?.code));
    if (!c || !validInvite(code)) continue;
    codes.push({
      code, kind: c.kind === "event" ? "event" : "personal", label: str(c.label) || null, place: str(c.place) || null,
      expiresAt: str(c.expiresAt) || null, maxUses: typeof c.maxUses === "number" && c.maxUses > 0 ? Math.floor(c.maxUses) : null,
      uses: count(c.uses), active: c.active === true,
    });
  }
  const rates = b.rates as Raw;
  const com = b.commission as Raw;
  const subs: SubHelper[] = [];
  for (const f of Array.isArray(b.facilitators) ? (b.facilitators as Raw[]) : []) {
    const fid = str(f?.id);
    if (!f || !fid) continue;
    subs.push({ id: fid, name: str(f.name), place: str(f.place) || null, eligible: f.eligible === true, totals: totals(f.totals as Raw), people: people(f.people), supervisionEarned: amount(f.supervisionEarned) });
  }
  return {
    id, name: str(b.name), role: b.role, eligible: b.eligible === true,
    rates: { direct: rate(rates?.direct), supervision: rate(rates?.supervision) },
    currency: validCurrency(b.currency) ? b.currency : "PHP",
    paymentMonths: validMonths(b.paymentMonths) ? b.paymentMonths : null,
    codes, direct: totals(b.direct as Raw), people: people(b.people),
    commission: {
      direct: money(com?.direct as Raw), supervision: money(com?.supervision as Raw),
      accrued: amount(com?.accrued), paid: amount(com?.paid), total: amount(com?.total), thisMonth: amount(com?.thisMonth),
    },
    // Only an Ambassador looks after Facilitators, whatever the answer holds.
    facilitators: b.role === "ambassador" ? subs : null,
  };
}

/** Why a person needs their helper's support: clumps not accepted, or no land registered yet. */
export function personNeed(p: Person): "rejected" | "noLand" | null {
  if (p.rejected > 0) return "rejected";
  return p.plots === 0 && p.registered === 0 ? "noLand" : null;
}
/** People who need support first (clumps not accepted, then no land yet), then by name. */
export function sortPeople(list: Person[]): Person[] {
  const rank = (p: Person) => {
    const need = personNeed(p);
    return need === "rejected" ? 0 : need === "noLand" ? 1 : 2;
  };
  return [...list].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/** The sums over all of an Ambassador's Facilitators. */
export function sumFacilitators(list: SubHelper[]): { totals: Totals; supervisionEarned: number } {
  const t: Totals = { people: 0, peopleWithLand: 0, plots: 0, areaM2: 0, clumps: { registered: 0, approved: 0, pending: 0, rejected: 0 }, earned: 0 };
  let supervisionEarned = 0;
  for (const f of list) {
    t.people += f.totals.people;
    t.peopleWithLand += f.totals.peopleWithLand;
    t.plots += f.totals.plots;
    t.areaM2 += f.totals.areaM2;
    t.clumps.registered += f.totals.clumps.registered;
    t.clumps.approved += f.totals.clumps.approved;
    t.clumps.pending += f.totals.clumps.pending;
    t.clumps.rejected += f.totals.clumps.rejected;
    t.earned += f.totals.earned;
    supervisionEarned += f.supervisionEarned;
  }
  return { totals: t, supervisionEarned };
}

/** The helper's own lasting code, and the codes made for gatherings (open ones first). */
export function personalCode(codes: InviteCode[]): InviteCode | null {
  return codes.find((c) => c.kind === "personal" && c.active) ?? null;
}
export function eventCodes(codes: InviteCode[]): InviteCode[] {
  return codes.filter((c) => c.kind === "event").sort((a, b) => Number(b.active) - Number(a.active));
}

/** How long a new event code may run. */
export const CODE_DAYS = [null, 1, 7, 30] as const;
/** The end of the last day a code is good for, by the phone's clock; null for a code with no end. */
export function expiryFor(days: number | null, now: Date): string | null {
  if (days == null) return null;
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days - 1, 23, 59, 59);
  return end.toISOString();
}

/** What is sent to make an event code, or which field stops it: the label needs 2 to 80 characters, the limit a whole number. */
export function newCodeBody(input: { label: string; place: string; days: number | null; maxUses: string }, now: Date) {
  const label = input.label.trim().replace(/\s+/g, " ");
  if (label.length < 2 || label.length > 80) return { problem: "label" as const };
  const uses = input.maxUses.trim();
  if (uses && (!/^\d{1,6}$/.test(uses) || Number(uses) < 1)) return { problem: "maxUses" as const };
  return { body: { _label: label, _place: input.place.trim() || null, _expires_at: expiryFor(input.days, now), _max_uses: uses ? Number(uses) : null } };
}

/**
 * What a helper may expect each month: every clump their farmers registered, approved or not, times BST's rate.
 * It is an estimate only; what BST has recorded or paid is shown beside it, never mixed into it.
 */
export interface Estimate {
  /** Clumps that count: approved ones and those still waiting for BST's check. */
  clumps: number;
  approved: number;
  pending: number;
  rate: number;
  monthly: number;
  /** Over the whole payment period; null when the back office sent no period. */
  total: number | null;
}
type Counted = Pick<Clumps, "registered" | "approved" | "pending">;

/** Null when the back office sent no rate: the phone never makes one up. */
export function estimate(c: Counted, rate: number | null, months: number | null): Estimate | null {
  if (rate == null) return null;
  const sums = estimateEarnings(c.registered, rate, months ?? 0);
  return { clumps: c.registered, approved: c.approved, pending: c.pending, rate, monthly: sums.monthly, total: months == null ? null : sums.total };
}

/** One person's part of their helper's estimate. */
export function personEstimate(p: Counted, rate: number | null, months: number | null): Estimate | null {
  return estimate(p, rate, months);
}

export interface DashboardEstimate {
  /** For the farmers the helper signed up themselves. */
  direct: Estimate;
  /** An Ambassador only: for the farmers of the Facilitators they look after. */
  supervision: Estimate | null;
  monthly: number;
  total: number | null;
  approved: number;
  pending: number;
}

/** A helper's whole estimate: their own farmers at the direct rate and, for an Ambassador, their Facilitators' farmers at the supervision rate. */
export function dashboardEstimate(d: Pick<Dashboard, "direct" | "rates" | "paymentMonths" | "facilitators">): DashboardEstimate | null {
  const direct = estimate(d.direct.clumps, d.rates.direct, d.paymentMonths);
  if (!direct) return null;
  const supervision = d.facilitators ? estimate(sumFacilitators(d.facilitators).totals.clumps, d.rates.supervision, d.paymentMonths) : null;
  const cents = (n: number) => Math.round(n * 100) / 100;
  return {
    direct, supervision,
    monthly: cents(direct.monthly + (supervision?.monthly ?? 0)),
    total: direct.total == null ? null : cents(direct.total + (supervision?.total ?? 0)),
    approved: direct.approved + (supervision?.approved ?? 0),
    pending: direct.pending + (supervision?.pending ?? 0),
  };
}

/** Which notes stand under an estimate: clumps still waiting depend on approval; approved ones are paid only when the farmer is paid. */
export function estimateNotes(e: { approved: number; pending: number }): { pending: boolean; approved: boolean } {
  return { pending: e.pending > 0, approved: e.approved > 0 };
}
