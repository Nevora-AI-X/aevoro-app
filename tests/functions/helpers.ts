import type { TestUser } from '../db/helpers'

export const FUNCTIONS = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1`
export const ORIGIN = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'

/** Calls a server function the way the app's pages do. */
export async function call(name: string, body: unknown, user?: TestUser) {
  const token = user && (await user.client.auth.getSession()).data.session!.access_token
  return fetch(`${FUNCTIONS}/${name}`, {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body instanceof FormData ? body : JSON.stringify(body),
  })
}
