import "server-only";
import { createHash, randomBytes } from "node:crypto";

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** A new one-time link token, and the fingerprint the database keeps in its place. */
export function newInviteToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashInviteToken(token)! };
}

/** The fingerprint of a token from a link, or null if it can't be one of ours. */
export function hashInviteToken(token: string) {
  return TOKEN.test(token) ? createHash("sha256").update(token).digest("hex") : null;
}
