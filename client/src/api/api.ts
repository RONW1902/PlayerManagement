import axios from 'axios'
import { createClient } from '@supabase/supabase-js'

export const demoMode = import.meta.env.DEV && import.meta.env.VITE_DEMO_MODE === 'true'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

export const supabase =
  !demoMode && supabaseUrl && supabaseKey
    ? createClient(supabaseUrl, supabaseKey)
    : null

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
})

export const demoStorageKey = 'ragnarok-demo-token'
export const guildStorageKey = 'ragnarok-guild-id'

api.interceptors.request.use(async (config) => {
  let token: string | null = null
  if (demoMode) {
    token = sessionStorage.getItem(demoStorageKey)
  } else if (supabase) {
    const { data } = await supabase.auth.getSession()
    token = data.session?.access_token ?? null
  }
  if (token) config.headers.Authorization = `Bearer ${token}`
  const guildId = localStorage.getItem(guildStorageKey)
  if (guildId && !demoMode) config.headers['X-Guild-Id'] = guildId
  return config
})

export function errorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const message = error.response?.data?.error
    if (typeof message === 'string') return message
    if (!error.response) return 'Cannot connect to the server. Check that the backend is running.'
    return error.message
  }
  if (error instanceof Error) return error.message
  return 'An unexpected error occurred'
}
