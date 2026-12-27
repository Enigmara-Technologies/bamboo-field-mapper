import { useSyncExternalStore } from "react";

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
}

const KEY = "bst_helper_session";
let state: HelperState = { status: "starting", dashboard: null, loading: false, problem: null, loadedAt: 0 };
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

async function forget() {
  access = null;
  refresh = null;
  uid = null;
  await secureDelete(KEY);
  set({ status: "out", dashboard: null, loading: false, problem: null, loadedAt: 0 });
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

let started = false;
/** Look for an earlier sign-in when the app opens. */
export async function initHelper() {
  if (started) return;
  started = true;
  refresh = await secureGet(KEY);
  set({ status: refresh ? "in" : "out" });
}

/** Fetch the helper's codes, people and incentives again. */
export async function loadDashboard(): Promise<void> {
  if (state.status !== "in" || state.loading) return;
  set({ loading: true, problem: null });
  const res = await rpc("my_helper_dashboard", {});
  if (res === "ended") return;
  if (res === "offline") return set({ loading: false, problem: "offline" });
  const dashboard = res.status === 200 ? parseDashboard(res.body) : null;
  if (dashboard === "not_helper") return void (await helperSignOut());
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
  if (!dashboard || dashboard === "not_helper") {
    // Not a Facilitator or Ambassador: nothing stays signed in on the phone.
    await helperSignOut();
    return dashboard === "not_helper" ? "not_helper" : "failed";
  }
  set({ status: "in", dashboard, loading: false, problem: null, loadedAt: Date.now() });
  return "ok";
}

/** Sign the helper out: the pass is taken off the phone and the figures leave memory. */
export async function helperSignOut(): Promise<void> {
  const token = access?.token;
  await forget();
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
