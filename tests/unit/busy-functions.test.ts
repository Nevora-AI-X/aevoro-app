import { describe, expect, it } from 'vitest'
import { BusyError, oneAtATime } from '@/lib/one-at-a-time'
import { retrying } from '@/lib/retry'

describe('heavy work in a server function', () => {
  it('runs one at a time, refuses the rest, and is free again after success or failure', async () => {
    const arrive = oneAtATime()
    const first = arrive()
    const cameTogether = arrive()
    let finish = () => {}
    const work = first(() => new Promise<string>((r) => (finish = () => r('done'))))
    const cameDuring = arrive()
    await expect(cameTogether(async () => 1)).rejects.toBeInstanceOf(BusyError)
    finish()
    expect(await work).toBe('done')
    // These were let in before the computing time of the first was counted.
    await expect(cameTogether(async () => 1)).rejects.toBeInstanceOf(BusyError)
    await expect(cameDuring(async () => 1)).rejects.toBeInstanceOf(BusyError)
    await expect(arrive()(() => Promise.reject(new Error('broke')))).rejects.toThrow('broke')
    expect(await arrive()(async () => 'next')).toBe('next')
  })
})

describe('a request that was turned away', () => {
  const sender = (...statuses: number[]) => {
    const sent: number[] = []
    return { sent, send: async () => (sent.push(1), new Response(null, { status: statuses[Math.min(sent.length, statuses.length) - 1] })) }
  }
  const waits: number[] = []
  const wait = async (ms: number) => void waits.push(ms)

  it('is sent again until it is taken, waiting longer each time', async () => {
    const s = sender(503, 503, 200)
    expect((await retrying(s.send, [503], wait)).status).toBe(200)
    expect(s.sent).toHaveLength(3)
    expect(waits[1]).toBeGreaterThan(waits[0])
  })

  it('is not sent again for other answers, and gives up in the end', async () => {
    const other = sender(546)
    expect((await retrying(other.send, [503], wait)).status).toBe(546)
    expect(other.sent).toHaveLength(1)
    const never = sender(503)
    expect((await retrying(never.send, [503], wait)).status).toBe(503)
    expect(never.sent).toHaveLength(6)
  })
})
