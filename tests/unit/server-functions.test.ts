import { describe, expect, it, vi } from 'vitest'

let handle: (req: Request) => Promise<Response>
vi.stubGlobal('Deno', { serve: (h: typeof handle) => (handle = h) })
vi.stubEnv('APP_ORIGINS', 'https://app.example.com, https://www.example.com')
const { json, serve } = await import('../../functions/shared')
serve(async (req) => (req.headers.has('x-break') ? Promise.reject(new Error('secret detail')) : json(200, { ok: true })))

const ask = (method: string, headers: Record<string, string>) => handle(new Request('https://functions.example.com/', { method, headers }))
const allowed = async (origin: string, method = 'POST') => (await ask(method, { Origin: origin })).headers.get('access-control-allow-origin')

describe('every server function', () => {
  it('lets browsers read answers only on the app\'s own pages', async () => {
    expect(await allowed('https://app.example.com')).toBe('https://app.example.com')
    expect(await allowed('https://www.example.com', 'OPTIONS')).toBe('https://www.example.com')
    expect(await allowed('https://evil.example')).toBeNull()
    expect(await allowed('https://app.example.com.evil.example', 'OPTIONS')).toBeNull()
  })

  it('is never stored by caches, takes only POST, and hides why something broke', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await ask('POST', {})).headers.get('cache-control')).toBe('private, no-store')
    expect((await ask('GET', {})).status).toBe(405)
    const broken = await ask('POST', { 'x-break': '1' })
    expect(broken.status).toBe(500)
    expect(await broken.text()).not.toContain('secret')
  })
})
