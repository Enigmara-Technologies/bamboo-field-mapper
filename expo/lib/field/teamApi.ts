import { fn, PUBLIC_KEY, SERVER } from "./server";
import { parseHelperTerms, parseTeamInvite, teamRefusal, type HelperTerms, type TeamInvite, type TeamRefusal } from "./team";

async function post(url: string, body: unknown, ms: number): Promise<{ status: number; body: unknown } | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), ms);
  try {
    const res = await fetch(url, { method: "POST", headers: { apikey: PUBLIC_KEY, "content-type": "application/json" }, body: JSON.stringify(body), signal: abort.signal });
    return { status: res.status, body: await res.json().catch(() => null) };
  } catch {
    // No answer at all: there is no internet, or it is too weak.
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Ask the back office whether BST's invitation is still good, and for BST's terms for Facilitators and Ambassadors. */
export async function openTeamInvite(token: string): Promise<{ invite: TeamInvite; terms: HelperTerms } | { problem: "offline" | "gone" | "failed" }> {
  const [invite, terms] = await Promise.all([
    post(fn("team-invitations"), { action: "resolve", token }, 30000),
    post(`${SERVER}/rest/v1/rpc/helper_terms_config`, {}, 30000),
  ]);
  if (!invite || !terms) return { problem: "offline" };
  if (invite.status === 410 || invite.status === 404) return { problem: "gone" };
  const parsedInvite = invite.status === 200 ? parseTeamInvite(invite.body) : null;
  const parsedTerms = terms.status === 200 ? parseHelperTerms(terms.body) : null;
  return parsedInvite && parsedTerms ? { invite: parsedInvite, terms: parsedTerms } : { problem: "failed" };
}

/** Only BST's terms again, after the back office said they changed while the form was open. */
export async function loadHelperTerms(): Promise<HelperTerms | null> {
  const res = await post(`${SERVER}/rest/v1/rpc/helper_terms_config`, {}, 30000);
  return res && res.status === 200 ? parseHelperTerms(res.body) : null;
}

/**
 * Register the invited person. Nothing they typed is written to the phone: a registration that does not get
 * through is sent again by the person, or not at all.
 */
export async function sendTeamRegistration(body: object): Promise<"ok" | "offline" | TeamRefusal> {
  const res = await post(fn("team-invitations"), body, 90000);
  if (!res) return "offline";
  if (res.status === 200 && (res.body as { ok?: unknown } | null)?.ok === true) return "ok";
  return teamRefusal(res.status, res.body);
}
