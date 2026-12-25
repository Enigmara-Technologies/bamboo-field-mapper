import { normaliseFarmerId, validCurrency, validFarmerId, validMonths, validRate } from "./rules";
import type { Farmer, Helper, Network, NetworkFarmer, Role } from "./types";

/** What a facilitator or ambassador gets per approved clump each month until the server sends BST's own figures. */
export const DEFAULT_DIRECT_RATE = 0.8;
export const DEFAULT_SUPERVISION_RATE = 0.2;

const count = (n: unknown) => (typeof n === "number" && Number.isInteger(n) && n >= 0 ? n : 0);
const person = (v: unknown): { id: string; name: string } | null => {
  const p = v as { id?: unknown; name?: unknown } | null;
  if (!p || typeof p.id !== "string" || !validFarmerId(p.id)) return null;
  return { id: p.id, name: typeof p.name === "string" ? p.name.trim() : "" };
};

/** Why an ID cannot be given as the person who helped: it is not a BST ID, or it is the farmer's own. */
export function helperProblem(rawId: string, farmerId: string): "invalid" | "self" | null {
  const id = normaliseFarmerId(rawId);
  if (!validFarmerId(id)) return "invalid";
  return id === farmerId ? "self" : null;
}

/**
 * Every farmer must name the facilitator or ambassador who helped them sign up before they can record.
 * Facilitators and ambassadors themselves are not asked: BST assigns them in the back office.
 */
export function needsHelper(farmer: Pick<Farmer, "id" | "helper" | "role">, helpers: Helper[]): boolean {
  if (farmer.helper) return false;
  if (farmer.role === "facilitator" || farmer.role === "ambassador") return false;
  return !helpers.some((h) => h.id === farmer.id);
}

/** The people a search finds: by name, place or ID. The farmer's own entry is never offered. */
export function findHelpers(list: Helper[], query: string, farmerId = ""): Helper[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const id = normaliseFarmerId(query);
  return list.filter((h) => {
    if (h.id === farmerId) return false;
    if (!words.length) return true;
    const hay = `${h.name} ${h.place ?? ""}`.toLowerCase();
    return words.every((w) => hay.includes(w)) || (id.length >= 3 && h.id.startsWith(id));
  });
}

/**
 * What the server says about the signed-in person beyond their clumps: their role, and who helped them sign up.
 * `helper` is left out when the server said nothing about it.
 */
export function farmerLink(value: unknown): { role: Role; helper?: { id: string; name: string } | null } | null {
  if (!value || typeof value !== "object") return null;
  const v = value as { role?: unknown; facilitator?: unknown };
  const role: Role = v.role === "facilitator" || v.role === "ambassador" ? v.role : "farmer";
  if (!("facilitator" in v)) return { role };
  return { role, helper: v.facilitator === null ? null : (person(v.facilitator) ?? undefined) };
}

/** The server's answer to "this farmer was helped by that person": only its confirmation for this exact farmer counts. */
export function linkAnswer(body: unknown, farmerId: string): { helper: { id: string; name: string } | null } | null {
  const b = body as { ok?: unknown; farmerId?: unknown; facilitator?: unknown } | null;
  if (!b || b.ok !== true || b.farmerId !== farmerId) return null;
  if (b.facilitator === null) return { helper: null };
  const helper = person(b.facilitator);
  return helper ? { helper } : null;
}

/** The server's account of a facilitator's or ambassador's farmers, when it says it in a way the phone understands. */
export function parseNetwork(value: unknown, now: number): Network | null {
  const v = value as {
    ok?: unknown; role?: unknown; rates?: { direct?: unknown; supervision?: unknown }; currency?: unknown; paymentMonths?: unknown;
    direct?: { farmers?: unknown; farmersWithClumps?: unknown; clumps?: Record<string, unknown> };
    supervised?: { facilitators?: unknown; farmers?: unknown; clumps?: Record<string, unknown> } | null;
    farmers?: unknown;
  } | null;
  if (!v || v.ok !== true || (v.role !== "facilitator" && v.role !== "ambassador")) return null;
  const list: NetworkFarmer[] = [];
  if (Array.isArray(v.farmers)) {
    for (const f of v.farmers as Record<string, unknown>[]) {
      if (!f || typeof f.id !== "string" || !f.id) continue;
      list.push({
        id: f.id,
        name: typeof f.name === "string" ? f.name.trim() : "",
        registered: count(f.registered), approved: count(f.approved), pending: count(f.pending), rejected: count(f.rejected),
      });
    }
  }
  const s = v.supervised;
  return {
    role: v.role,
    directRate: validRate(v.rates?.direct) ? v.rates.direct : DEFAULT_DIRECT_RATE,
    supervisionRate: validRate(v.rates?.supervision) ? v.rates.supervision : DEFAULT_SUPERVISION_RATE,
    currency: validCurrency(v.currency) ? v.currency : "PHP",
    months: validMonths(v.paymentMonths) ? v.paymentMonths : 60,
    farmers: count(v.direct?.farmers),
    farmersWithClumps: count(v.direct?.farmersWithClumps),
    registered: count(v.direct?.clumps?.registered),
    approved: count(v.direct?.clumps?.approved),
    pending: count(v.direct?.clumps?.pending),
    rejected: count(v.direct?.clumps?.rejected),
    supervised: v.role === "ambassador" && s
      ? { facilitators: count(s.facilitators), farmers: count(s.farmers), registered: count(s.clumps?.registered), approved: count(s.clumps?.approved) }
      : null,
    list,
    at: now,
  };
}

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * What a network could bring each month. A clump counts for the person who signed its farmer up at the direct amount,
 * and for the ambassador overseeing that facilitator at the smaller amount; nothing is counted twice.
 * "possible": if every registered clump is approved and stays alive. "approved": the clumps BST has approved so far.
 */
export function networkEarnings(n: Network): { possible: number; approved: number; possibleTotal: number } {
  const over = n.supervised;
  const possible = cents(n.registered * n.directRate + (over ? over.registered * n.supervisionRate : 0));
  const approved = cents(n.approved * n.directRate + (over ? over.approved * n.supervisionRate : 0));
  return { possible, approved, possibleTotal: cents(possible * n.months) };
}

/** Why a farmer needs a visit, most urgent first: clumps not accepted, no clumps at all, clumps still waiting for the check. */
export function farmerNeed(f: NetworkFarmer): "rejected" | "none" | "pending" | null {
  if (f.rejected > 0) return "rejected";
  if (f.registered === 0) return "none";
  return f.pending > 0 ? "pending" : null;
}

/** The farmers of a network with those who need a visit first, then by name. */
export function sortNetwork(list: NetworkFarmer[]): NetworkFarmer[] {
  const rank = { rejected: 0, none: 1, pending: 2 } as const;
  const of = (f: NetworkFarmer) => {
    const need = farmerNeed(f);
    return need ? rank[need] : 3;
  };
  return [...list].sort((a, b) => of(a) - of(b) || a.name.localeCompare(b.name));
}

/** The network is asked for again after this long, or when its owner asks. */
export const NETWORK_FRESH_MS = 10 * 60 * 1000;
