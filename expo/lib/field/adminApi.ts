import {
  activityQuery, farmerQuery, farmersQuery, membersQuery, overviewQuery, parseActivity, parseFarmer, parseFarmers, parseMembers, parseOverview, parsePush,
  prefsChange, refusal, testOutcome,
  type ActivityEvent, type AdminProblem, type Days, type FarmerDetail, type FarmerFilter, type FarmerRow, type Got, type MemberRow, type Overview, type Prefs, type PushState,
} from "./admin";
import { APP_VERSION } from "./appVersion";
import { authed, notAdmin } from "./helperSession";

/**
 * BST's admin service. Every call carries the signed-in person's own pass; the back office checks on each one that
 * they are an admin. Answers go to the screen that asked and nowhere else: nothing is written to the phone.
 */
const PATH = "/functions/v1/field-admin";
export type Failed = { problem: AdminProblem };
export const failed = (v: unknown): v is Failed => typeof v === "object" && v != null && "problem" in v;

async function ask(query: string | null, body?: object): Promise<{ status: number; body: unknown } | Failed> {
  const res = await authed(query ? `${PATH}?${query}` : PATH, body ? { body } : { method: "GET" });
  if (res === "offline" || res === "ended") return { problem: res };
  // Not an admin (any more): every admin page closes, whatever was asked.
  if (res.status === 403) notAdmin();
  return res;
}
async function read<T>(query: string, parse: (body: unknown) => T | null): Promise<T | Failed> {
  const res = await ask(query);
  if (failed(res)) return res;
  const bad = refusal(res.status, res.body);
  if (bad) return { problem: bad };
  const got = parse(res.body);
  return got ?? { problem: "failed" };
}

export const loadOverview = (days: Days = {}): Promise<Overview | Failed> => read(overviewQuery(days), parseOverview);
export const loadFarmers = (filter: FarmerFilter, limit: number, offset: number): Promise<Got<FarmerRow> | Failed> => read(farmersQuery(filter, limit, offset), parseFarmers);
export const loadFarmer = (id: string): Promise<FarmerDetail | Failed> => read(farmerQuery(id), (b) => parseFarmer(b, id));
export const loadMembers = (search: string, limit: number, offset: number): Promise<Got<MemberRow> | Failed> => read(membersQuery(search, limit, offset), parseMembers);
export const loadActivity = (limit: number, before?: number): Promise<{ events: ActivityEvent[]; received: number } | Failed> => read(activityQuery(limit, before), parseActivity);
export const loadPush = (): Promise<PushState | Failed> => read("view=push", parsePush);

async function act(body: object): Promise<PushState | Failed> {
  const res = await ask(null, body);
  if (failed(res)) return res;
  const bad = refusal(res.status, res.body);
  if (bad) return { problem: bad };
  return parsePush(res.body) ?? { problem: "failed" };
}

/** Save the admin's own alert choices. Only what changed is sent. */
export async function savePrefs(now: Prefs, next: Partial<Prefs>): Promise<PushState | Failed | null> {
  const change = prefsChange(now, next);
  return change ? act({ action: "push_prefs", ...change }) : null;
}
/** Put this phone on the signed-in admin's alert list. The token is never logged, copied or shown. */
export const registerToken = (token: string) => act({ action: "push_token", token, platform: "android", appVersion: APP_VERSION });
export const removeToken = (token: string) => act({ action: "push_token_remove", token });

/** One test alert to the admin's own phones. "sent" only when at least one phone got it. */
export async function testPush(): Promise<ReturnType<typeof testOutcome>> {
  const res = await ask(null, { action: "push_test" });
  if (failed(res)) return res.problem;
  return testOutcome(res.status, res.body);
}
