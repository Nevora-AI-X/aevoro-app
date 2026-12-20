import { readFileSync } from 'node:fs'

// Next.js skips .env.local when NODE_ENV is "test", so load it here.
// Tests only ever run against the local Supabase stack.
for (const line of readFileSync('.env.local', 'utf8').split('\n')) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/)
  if (match && !process.env[match[1]]) process.env[match[1]] = match[2]
}
