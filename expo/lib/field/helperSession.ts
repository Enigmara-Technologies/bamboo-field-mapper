import { useSyncExternalStore } from "react";

import { isAdminAnswer } from "./admin";
import { parseDashboard, type Dashboard } from "./helper";
import { secureDelete, secureGet, secureSet } from "./secure";
import { PUBLIC_KEY, SERVER } from "./server";

/**
 * A Facilitator's or Ambassador's sign-in with their BST account. People lists and incentive figures are private:
 * they are fetched for the signed-in helper and held in memory only, never written to the phone.
 */
export interface HelperState {
  /** "starting": the phone is still looking for an earlier sign-in. */
  status: "starting" | "out" | "in";
  dashboard: Dashboard | null;
  loading: boolean;
  problem: "offline" | "failed" | null;
  loadedAt: number;
  /** Whether the back office confirmed this account as a BST admin. Null: not asked yet. Never taken from a role on the phone. */
  admin: boolean | null;
  /** The account is no Facilitator or Ambassador: it stays signed in only because it is an admin's. */
  notHelper: boolean;
}

const KEY = "bst_helper_session";
let state: HelperState = { status: "starting", dashboard: null, loading: false, problem: null, loadedAt: 0, admin: null, notHelper: false };
// The pass for the back office. It lives in memory; only what renews it goes into the phone's protected storage.
let access: { token: string; until: number } | null = null;
let refresh: string | null = null;
// Who the pass belongs to at BST. Needed to find the person's own badge and documents.
let uid: string | null = null;

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
function set(next: Partial<HelperState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}
/** What the phone holds about the signed-in helper right now. */
export const helperNow = () => state;
export function useHelper(): HelperState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

type Answer = { status: number; body: unknown };
interface Call {
  method?: "GET" | "POST" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
}

async function send(path: string, call: Call, bearer?: string): Promise<Answer | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 30000);
  try {
    const headers: Record<string, string> = { apikey: PUBLIC_KEY, ...call.headers };
    if (call.body !== undefined) headers["content-type"] = "application/json";
    if (bearer) headers.Authorization = `Bearer ${bearer}`;
    const res = await fetch(`${SERVER}${path}`, { method: call.method ?? "POST", headers, body: call.body === undefined ? undefined : JSON.stringify(call.body), signal: abort.signal });
    return { status: res.status, body: await res.json().catch(() => null) };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
const post = (path: string, body: unknown, bearer?: string) => send(path, { body }, bearer);

async function keep(body: unknown): Promise<boolean> {
  const b = body as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; user?: { id?: unknown } } | null;
  if (!b || typeof b.access_token !== "string" || typeof b.refresh_token !== "string") return false;
  const seconds = typeof b.expires_in === "number" && b.expires_in > 0 ? b.expires_in : 3600;
  access = { token: b.access_token, until: Date.now() + seconds * 1000 };
  refresh = b.refresh_token;
  if (typeof b.user?.id === "string") uid = b.user.id;
  await secureSet(KEY, refresh);
  return true;
}

/**
 * What must happen when the account leaves this phone: an admin's phone is taken off BST's alert list.
 * `bearer`: a pass that is still good, or null when there is none (no internet, or the sign-in already ended).
 */
interface LeaveHook {
  /** Whether a pass is worth fetching for it. */
  wants: () => Promise<boolean>;
  run: (bearer: string | null) => Promise<void>;
}
let leaveHook: LeaveHook | null = null;
export function setLeaveHook(hook: LeaveHook) {
  leaveHook = hook;
}

async function forget(bearer: string | null = null) {
  access = null;
  refresh = null;
  uid = null;
  adminAsked = null;
  await secureDelete(KEY);
  // Everything private leaves the screen first; the alert list is dealt with right after.
  set({ status: "out", dashboard: null, loading: false, problem: null, loadedAt: 0, admin: null, notHelper: false });
  await leaveHook?.run(bearer).catch(() => {});
}

let renewing: Promise<"ok" | "offline" | "ended"> | null = null;
/** Get a fresh pass with what the phone kept. One at a time: what renews it can be used only once. */
function renew(): Promise<"ok" | "offline" | "ended"> {
  renewing ??= (async () => {
    try {
      if (!refresh) return "ended";
      const res = await post("/auth/v1/token?grant_type=refresh_token", { refresh_token: refresh });
      if (!res) return "offline";
      if (res.status === 200 && (await keep(res.body))) return "ok";
      // The back office no longer accepts it: the helper signs in again.
      if (res.status >= 400 && res.status < 500) return "ended";
      return "offline";
    } finally {
      renewing = null;
    }
  })();
  return renewing;
}

/** A pass that is good for the next minute at least. "ended": the sign-in is over and the helper has been signed out. */
async function pass(force = false): Promise<string | "offline" | "ended"> {
  if (force || !access || access.until - Date.now() < 60000) {
    const renewed = await renew();
    if (renewed === "ended") {
      await forget();
      return "ended";
    }
    if (renewed === "offline") return "offline";
  }
  return access!.token;
}

/** One private call for the signed-in helper. "ended": the sign-in is over and the helper has been signed out. */
export async function authed(path: string, call: Call = {}): Promise<Answer | "offline" | "ended"> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await pass(attempt > 0);
    if (token === "offline" || token === "ended") return token;
    const res = await send(path, call, token);
    if (!res) return "offline";
    if (res.status !== 401) return res;
  }
  await forget();
  return "ended";
}
const rpc = (name: string, body: unknown) => authed(`/rest/v1/rpc/${name}`, { body });

let adminAsked: Promise<"yes" | "no" | "offline" | "ended"> | null = null;
/**
 * Ask the back office whether the signed-in account is a BST admin. Only its own "yes" counts: a BST ID, a role
 * kept on the phone or an invite code never does. "offline": it could not be asked, so nothing admin is shown.
 */
export function checkAdmin(): Promise<"yes" | "no" | "offline" | "ended"> {
  adminAsked ??= (async () => {
    try {
      await initHelper();
      if (state.status !== "in") return "ended";
      const res = await authed("/functions/v1/field-admin?view=me", { method: "GET" });
      if (res === "offline" || res === "ended") return res;
      // The sign-in may have ended while the answer was on its way.
      if (state.status !== "in") return "ended";
      if (res.status >= 500) return "offline";
      const admin = isAdminAnswer(res.status, res.body);
      set({ admin });
      return admin ? "yes" : "no";
    } finally {
      adminAsked = null;
    }
  })();
  return adminAsked;
}
/** The back office refused an admin request: every admin page closes at once. */
export function notAdmin() {
  if (state.admin !== false) set({ admin: false });
}

/** The pass itself, for sending a file, which goes up outside the ordinary calls. */
export async function helperPass(): Promise<{ token: string; uid: string } | "offline" | "ended"> {
  const token = await pass();
  if (token === "offline" || token === "ended") return token;
  // A sign-in found when the app opened says who it belongs to only once it has been renewed.
  if (!uid) {
    const again = await pass(true);
    if (again === "offline" || again === "ended") return again;
    if (!uid) return "offline";
    return { token: again, uid };
  }
  return { token, uid };
}

/**
 * A pass for one call only, for someone with a BST account who is no Facilitator or Ambassador and so has no
 * pages here: nothing about it is kept. "wrong": the email or password is not right.
 */
export async function onePass(email: string, password: string): Promise<string | "wrong" | "offline" | "failed"> {
  const res = await post("/auth/v1/token?grant_type=password", { email: email.trim(), password });
  if (!res) return "offline";
  if (res.status === 400 || res.status === 401 || res.status === 422) return "wrong";
  const token = (res.body as { access_token?: unknown } | null)?.access_token;
  return res.status === 200 && typeof token === "string" ? token : "failed";
}

let started: Promise<void> | null = null;
/** Look for an earlier sign-in when the app opens. */
export function initHelper(): Promise<void> {
  started ??= (async () => {
    refresh = await secureGet(KEY);
    set({ status: refresh ? "in" : "out" });
  })();
  return started;
}

/** Fetch the helper's codes, people and incentives again. */
export async function loadDashboard(): Promise<void> {
  // An admin who is no Facilitator or Ambassador has no such figures to fetch.
  if (state.status !== "in" || state.loading || state.notHelper) return;
  set({ loading: true, problem: null });
  const res = await rpc("my_helper_dashboard", {});
  if (res === "ended") return;
  if (res === "offline") return set({ loading: false, problem: "offline" });
  const dashboard = res.status === 200 ? parseDashboard(res.body) : null;
  if (dashboard === "not_helper") {
    // Only a BST admin stays signed in without being a Facilitator or Ambassador.
    const admin = state.admin === true ? "yes" : await checkAdmin();
    if (admin === "yes") return set({ loading: false, notHelper: true });
    if (admin === "offline") return set({ loading: false, problem: "offline" });
    return void (await helperSignOut());
  }
  if (!dashboard) return set({ loading: false, problem: "failed" });
  set({ loading: false, dashboard, loadedAt: Date.now() });
}

/** Sign in with the email and password of the helper's BST account. */
export async function helperSignIn(email: string, password: string): Promise<"ok" | "wrong" | "offline" | "not_helper" | "failed"> {
  const res = await post("/auth/v1/token?grant_type=password", { email: email.trim(), password });
  if (!res) return "offline";
  if (res.status === 400 || res.status === 401 || res.status === 422) return "wrong";
  if (res.status !== 200 || !(await keep(res.body))) return "failed";
  const first = await rpc("my_helper_dashboard", {});
  if (first === "offline" || first === "ended") {
    await forget();
    return first === "offline" ? "offline" : "failed";
  }
  const dashboard = first.status === 200 ? parseDashboard(first.body) : null;
  if (dashboard === "not_helper") {
    // No Facilitator or Ambassador. A BST admin stays signed in for the admin pages; anyone else does not.
    set({ status: "in" });
    const admin = await checkAdmin();
    if (admin === "yes") {
      set({ dashboard: null, loading: false, problem: null, notHelper: true });
      return "ok";
    }
    await helperSignOut();
    return admin === "offline" ? "offline" : "not_helper";
  }
  if (!dashboard) {
    await helperSignOut();
    return "failed";
  }
  set({ status: "in", dashboard, loading: false, problem: null, loadedAt: Date.now(), notHelper: false });
  // Whether this Facilitator or Ambassador is also an admin is asked quietly.
  void checkAdmin();
  return "ok";
}

/** Sign the helper out: the pass is taken off the phone and the figures leave memory. */
export async function helperSignOut(): Promise<void> {
  let token = access && access.until > Date.now() ? access.token : null;
  // An admin's phone is taken off BST's alert list with their own pass, so one is fetched if it ran out.
  if (!token && refresh && (await leaveHook?.wants().catch(() => false)) && (await renew()) === "ok") token = access?.token ?? null;
  await forget(token);
  // Tell the back office too, when it can be reached; the phone is signed out either way.
  if (token) void post("/auth/v1/logout?scope=local", {}, token);
}

/** Make a code for a gathering. The reasons are the back office's: not_allowed, invalid, too_many_codes. */
export async function createCode(body: object): Promise<{ code: string } | { problem: "not_allowed" | "invalid" | "too_many_codes" | "offline" | "failed" }> {
  const res = await rpc("helper_create_invite_code", body);
  if (res === "offline") return { problem: "offline" };
  if (res === "ended") return { problem: "failed" };
  const b = res.body as { ok?: unknown; code?: unknown; message?: unknown } | null;
  if (res.status === 200 && b?.ok === true && typeof b.code === "string") {
    await loadDashboard();
    return { code: b.code };
  }
  const message = typeof b?.message === "string" ? b.message : "";
  for (const reason of ["not_allowed", "invalid", "too_many_codes"] as const) if (message.includes(reason)) return { problem: reason };
  return { problem: "failed" };
}

/** Close one of the helper's own event codes. People already registered with it stay with the helper. */
export async function closeCode(code: string): Promise<"ok" | "offline" | "failed"> {
  const res = await rpc("helper_close_invite_code", { _code: code });
  if (res === "offline") return "offline";
  if (res === "ended" || res.status < 200 || res.status >= 300) return "failed";
  await loadDashboard();
  return "ok";
}
