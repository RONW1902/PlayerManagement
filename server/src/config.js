import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'

const envPath = fileURLToPath(new URL('../.env', import.meta.url))
if (fs.existsSync(envPath)) process.loadEnvFile(envPath)

export const demoMode =
  process.env.DEMO_MODE === 'true' && process.env.NODE_ENV !== 'production'

const url = process.env.SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

export const supabase =
  !demoMode && url && serviceKey
    ? createClient(url, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null

export const bucket = 'guild-images'

export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function fail(status, message) {
  throw new HttpError(status, message)
}
