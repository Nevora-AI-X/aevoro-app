const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** A new one-time link token, and the fingerprint the database keeps in its place. */
export async function newInviteToken() {
  const random = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(String.fromCharCode(...random)).replaceAll("+", "-").replaceAll("/", "_").replace("=", "");
  return { token, hash: (await hashInviteToken(token))! };
}

/** The fingerprint of a token from a link, or null if it can't be one of ours. */
export async function hashInviteToken(token: string) {
  if (!TOKEN.test(token)) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
