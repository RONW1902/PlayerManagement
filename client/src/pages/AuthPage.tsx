import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { Shield } from 'lucide-react'
import { api, demoMode, errorMessage, guildStorageKey } from '../api/api.ts'
import { useAuth } from '../hooks/useAuth.ts'
import { Button } from '../components/ui/Button.tsx'
import { Card } from '../components/ui/Card.tsx'
import { Input } from '../components/ui/Input.tsx'
import { Select } from '../components/ui/Select.tsx'
import { Field } from '../components/ui/Label.tsx'
import { ErrorState } from '../components/ui/Feedback.tsx'
import { rankLabels, type MasterOption, type Rank, type Role } from '../types/guild.ts'
import { JoinGuildForm } from '../components/JoinGuildForm.tsx'

interface InvitationInfo {
  guild_name: string
  guild_rank: Rank
  guild_rank_name: string
  jobs: MasterOption[]
  roles: MasterOption[]
  member: { username: string } | null
  character: { name: string; level: number; job: string; role: Role } | null
}

export default function AuthPage({ register = false }: { register?: boolean }) {
  const auth = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [completed, setCompleted] = useState(false)
  const [invitation, setInvitation] = useState(params.get('invite') ?? '')
  const [info, setInfo] = useState<InvitationInfo | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [character, setCharacter] = useState({ name: '', level: 1, job: 'Knight', role: 'Tank' as Role })

  if (auth.authenticated) {
    if (!auth.account && !auth.accountError) return null
    if (register && !completed && !demoMode && auth.account?.has_guild) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-background p-4">
          <Card className="w-full max-w-md space-y-4">
            <h1 className="text-xl font-semibold">Join a guild</h1>
            <JoinGuildForm initialInvitation={invitation} onJoined={(guildId) => {
              localStorage.setItem(guildStorageKey, guildId)
              navigate('/')
            }} />
            <Link className="text-sm text-accent" to="/">Return to dashboard</Link>
          </Card>
        </div>
      )
    }
    return <Navigate to={auth.account?.is_super_admin ? '/admin' : '/'} replace />
  }

  async function perform(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function checkInvitation(event: FormEvent) {
    event.preventDefault()
    await perform(async () => {
      const { data } = await api.post<InvitationInfo>('/auth/invitation', { invitation })
      setInfo(data)
      setCharacter((current) => ({
        ...current,
        job: data.jobs.some((job) => job.value === current.job) ? current.job : data.jobs[0]?.value ?? '',
        role: data.roles.some((role) => role.value === current.role) ? current.role : data.roles[0]?.value ?? '',
      }))
      if (data.member) setUsername(data.member.username)
    })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    await perform(async () => {
      if (register) {
        const { data } = await api.post<{ token?: string; guild_id: string }>('/auth/register', {
          invitation,
          email,
          password,
          username,
          ...(info?.member ? {} : { character }),
        })
        setCompleted(true)
        if (data.token) auth.acceptDemoToken(data.token)
        else {
          localStorage.setItem(guildStorageKey, data.guild_id)
          await auth.login(email, password)
        }
        navigate('/')
      } else {
        await auth.login(email, password)
        const { data } = await api.get<{ is_super_admin: boolean }>('/auth/me')
        navigate(data.is_super_admin ? '/admin' : '/')
      }
    })
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#227a68] to-[#2fbf8a] text-white">
            <Shield size={25} />
          </div>
          <h1 className="text-2xl font-semibold">Ragnarok: The New World</h1>
          <p className="mt-1 font-light text-muted">
            {register ? 'Join your guild with an invitation' : 'Sign in to your guild'}
          </p>
        </div>

        <div className="space-y-4">
          {auth.setupError && <ErrorState message={auth.setupError} onRetry={() => window.location.reload()} />}
          {error && <ErrorState message={error} />}

          {!auth.setupError && demoMode && !register && (
            <div className="space-y-3">
              <p className="rounded-xl bg-accent/10 p-3 text-sm text-accent">
                Local demo mode. Changes reset when the server restarts.
              </p>
              <div className="grid gap-2">
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void perform(() => auth.demoLogin('super_admin'))}
                >
                  Continue as Super Admin
                </Button>
                {(Object.keys(rankLabels) as Rank[]).map((rank) => (
                  <Button
                    key={rank}
                    variant={rank === 'guild_master' ? 'primary' : 'secondary'}
                    disabled={busy}
                    onClick={() => void perform(() => auth.demoLogin(rank))}
                  >
                    Continue as {rankLabels[rank]}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {!auth.setupError && register && !info && (
            <form onSubmit={checkInvitation} className="space-y-4">
              <Field label="Invitation code">
                <Input required value={invitation} onChange={(event) => setInvitation(event.target.value)} />
              </Field>
              {demoMode && <p className="text-xs text-muted">Demo invitation: DEMO-INVITE</p>}
              <Button type="submit" className="w-full" disabled={busy}>Check invitation</Button>
            </form>
          )}

          {!auth.setupError && (!register ? !demoMode : Boolean(info)) && (
            <form onSubmit={submit} className="space-y-4">
              {info && (
                <div className="rounded-xl bg-accent/10 p-3 text-sm">
                  Joining <strong>{info.guild_name}</strong> as {info.guild_rank_name}.
                  {info.character && <span> Character: {info.character.name}.</span>}
                </div>
              )}
              <Field label="Email">
                <Input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
              </Field>
              <Field label="Password">
                <Input
                  type="password"
                  autoComplete={register ? 'new-password' : 'current-password'}
                  required
                  minLength={register ? 8 : undefined}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </Field>
              {register && (
                <>
                  <Field label="Account username">
                    <Input required minLength={3} maxLength={40} pattern="[a-zA-Z0-9_.-]+" value={username} onChange={(event) => setUsername(event.target.value)} />
                  </Field>
                  {!info?.member && (
                    <>
                      <Field label="Character name">
                        <Input required maxLength={60} value={character.name} onChange={(event) => setCharacter({ ...character, name: event.target.value })} />
                      </Field>
                      <div className="grid grid-cols-2 gap-3">
                        <Field label="Class / job">
                          <Select value={character.job} onChange={(event) => setCharacter({ ...character, job: event.target.value })}>
                            {info?.jobs.map((job) => <option key={job.value} value={job.value}>{job.label}</option>)}
                          </Select>
                        </Field>
                        <Field label="Role">
                          <Select value={character.role} onChange={(event) => setCharacter({ ...character, role: event.target.value as Role })}>
                            {info?.roles.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}
                          </Select>
                        </Field>
                      </div>
                      <Field label="Level">
                        <Input type="number" required min={1} max={999} value={character.level} onChange={(event) => setCharacter({ ...character, level: Number(event.target.value) })} />
                      </Field>
                    </>
                  )}
                </>
              )}
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? 'Please wait...' : register ? 'Create account' : 'Sign in'}
              </Button>
            </form>
          )}

          <p className="text-center text-sm text-muted">
            {register
              ? <Link className="text-accent hover:underline" to="/login">Already have an account? Sign in</Link>
              : <Link className="text-accent hover:underline" to="/register">Have an invitation? Register</Link>}
          </p>
        </div>
      </Card>
    </div>
  )
}
