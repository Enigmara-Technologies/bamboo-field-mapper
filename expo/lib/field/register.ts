import { codeRefusal, parseInvite, registerAnswer, registerRefusal, type CodeRefusal, type Invite, type Registered, type RegisterRefusal } from "./invite";
import { fn, PUBLIC_KEY } from "./server";

async function call(url: string, init: { method: "GET" | "POST"; body?: string }, ms: number): Promise<{ status: number; body: unknown } | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), ms);
  try {
    const res = await fetch(url, {
      method: init.method,
      headers: init.body ? { apikey: PUBLIC_KEY, "content-type": "application/json" } : { apikey: PUBLIC_KEY },
      body: init.body,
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

/** Ask the back office whether an invite code is good. "offline": it could not be reached. */
export async function checkInvite(code: string): Promise<{ invite: Invite } | { refused: CodeRefusal | "server_error" | "offline" }> {
  const res = await call(`${fn("field-invite")}?code=${encodeURIComponent(code)}`, { method: "GET" }, 30000);
  if (!res) return { refused: "offline" };
  if (res.status === 200) {
    const invite = parseInvite(res.body);
    return invite ? { invite } : { refused: "server_error" };
  }
  return { refused: codeRefusal(res.body) };
}

/**
 * Register one person. Nothing about them is written to the phone here or anywhere else: a registration that
 * does not get through is tried again by the person, with the same request number, or not at all.
 */
export async function sendRegistration(body: object): Promise<{ registered: Registered } | { refused: RegisterRefusal | { reason: "offline" } }> {
  const res = await call(fn("field-register"), { method: "POST", body: JSON.stringify(body) }, 90000);
  if (!res) return { refused: { reason: "offline" } };
  if (res.status >= 200 && res.status < 300) {
    const registered = registerAnswer(res.body);
    return registered ? { registered } : { refused: { reason: "server_error" } };
  }
  return { refused: registerRefusal(res.body) };
}
