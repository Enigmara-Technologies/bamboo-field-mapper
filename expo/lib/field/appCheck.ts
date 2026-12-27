import { Platform } from "react-native";

import { APP_VERSION } from "./appVersion";
import { clientTime, type Locale } from "./invite";
import { agreeAnswer, agreeBody, parseAccount, parseApp, parseTerms, termsDueFor, type TermsDoc } from "./release";
import { fn, PUBLIC_KEY } from "./server";
import { getState, patchFarmer, updateSettings } from "./store";
import type { Farmer } from "./types";

const APP_URL = fn("field-app");
const TERMS_URL = fn("field-terms");
const CHECK_EVERY_MS = 30 * 60 * 1000;

async function call(url: string, body?: string, bearer?: string): Promise<{ status: number; body: unknown } | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 30000);
  try {
    const res = await fetch(url, {
      method: body ? "POST" : "GET",
      headers: { apikey: PUBLIC_KEY, ...(body ? { "content-type": "application/json" } : {}), ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
      body,
      signal: abort.signal,
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  } catch {
    // No answer at all: there is no internet, or it is too weak.
    return null;
  } finally {
    clearTimeout(timer);
  }
}

let last = { id: "", at: 0 };
/**
 * Ask the back office which app is the newest and, for the signed-in person, their role and whether they have agreed
 * to the current terms. A few bytes, at most every half hour. Nothing here touches what was recorded.
 */
export async function checkApp(farmerId: string, force = false): Promise<void> {
  const now = Date.now();
  if (!force && last.id === farmerId && now - last.at < CHECK_EVERY_MS) return;
  const query = [`platform=${Platform.OS}`, `version=${encodeURIComponent(APP_VERSION)}`, farmerId ? `farmerId=${encodeURIComponent(farmerId)}` : ""].filter(Boolean).join("&");
  const res = await call(`${APP_URL}?${query}`);
  // Not reached, or the back office does not offer this yet: the phone keeps what it knew.
  if (!res || res.status !== 200) return;
  const b = res.body as { ok?: unknown; app?: unknown; account?: unknown } | null;
  if (b?.ok !== true) return;
  last = { id: farmerId, at: now };
  const app = parseApp(b.app);
  const known = getState().settings.appInfo ?? null;
  if (JSON.stringify(app) !== JSON.stringify(known)) await updateSettings({ appInfo: app });
  const account = farmerId ? parseAccount(b.account, farmerId) : null;
  if (!account) return;
  const patch: Partial<Farmer> = { role: account.role };
  const due = termsDueFor(account);
  if (due !== undefined) patch.termsDue = due;
  const me = getState().settings.farmers.find((f) => f.id === farmerId);
  if (me && (me.role !== patch.role || (due !== undefined && (me.termsDue ?? null) !== due))) await patchFarmer(farmerId, patch);
}

/** The terms the signed-in person must agree to. "accepted": the back office says they already have. */
export async function loadTerms(farmerId: string): Promise<{ doc: TermsDoc } | { problem: "offline" | "failed" } | { accepted: true }> {
  const res = await call(`${TERMS_URL}?farmerId=${encodeURIComponent(farmerId)}`);
  if (!res) return { problem: "offline" };
  const doc = res.status === 200 ? parseTerms(res.body, farmerId) : null;
  if (doc === "accepted") {
    await patchFarmer(farmerId, { termsDue: null });
    return { accepted: true };
  }
  return doc ? { doc } : { problem: "failed" };
}

/**
 * Send the person's agreement. It counts only when the back office confirms it for them and for this version.
 * "outdated": the terms changed again in the meantime and must be read again.
 */
export async function sendAgreement(input: { farmerId: string; doc: TermsDoc; ticked: string[]; locale: Locale; requestId: string; pass?: string }): Promise<"ok" | "offline" | "outdated" | "account" | "failed"> {
  const { pass, ...rest } = input;
  const body = agreeBody({ ...rest, clientTime: clientTime(new Date()), appVersion: APP_VERSION });
  const res = await call(TERMS_URL, JSON.stringify(body), pass);
  if (!res) return "offline";
  // The back office wants proof that the BST account is this person's: they sign in first.
  if (res.status === 401) return "account";
  if (res.status >= 200 && res.status < 300 && agreeAnswer(res.body, input.farmerId, input.doc.version)) {
    await patchFarmer(input.farmerId, { termsDue: null });
    return "ok";
  }
  return (res.body as { reason?: unknown } | null)?.reason === "terms_outdated" ? "outdated" : "failed";
}
