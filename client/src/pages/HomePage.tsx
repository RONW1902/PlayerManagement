import { Link } from 'react-router-dom'
import { CalendarDays, Gavel, Megaphone, Pin, Swords, UserCheck, Users } from 'lucide-react'
import { useGuild } from '../context/GuildProvider.tsx'
import { ActivityChart, Badge, Card, EmptyState, PageHeader, ProgressRing, RoleChart } from '../components/ui/index.ts'
import type { Permission } from '../types/guild.ts'
import { formatDate, newest } from '../utils/format.ts'

export default function HomePage() {
  const { data, can, memberName, isOnline, label, path } = useGuild()
  const leader = data.guild_members.find((member) => member.guild_rank === 'guild_master')
  const now = Date.now()
  const online = data.guild_members.filter((member) => isOnline(member.id)).length
  const activeTeams = data.raid_teams.filter((team) => team.is_active)
  const upcoming = data.events
    .filter((event) => new Date(event.starts_at).getTime() >= now)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  const biddingReservations = data.bidding_entries ?? []
  const announcements = [...data.announcements]
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || newest(a, b))
    .slice(0, 4)

  const stats: { label: string; value: number; icon: typeof Users; to: string; permission: Permission }[] = [
    { label: 'Total members', value: data.guild_members.length, icon: Users, to: '/members', permission: 'view_members' as const },
    { label: 'Online', value: online, icon: UserCheck, to: '/members', permission: 'view_members' as const },
    { label: 'Offline', value: data.guild_members.length - online, icon: Users, to: '/members', permission: 'view_members' as const },
    { label: 'Active raid teams', value: activeTeams.length, icon: Swords, to: '/raids', permission: 'view_raids' as const },
    { label: 'Upcoming events', value: upcoming.length, icon: CalendarDays, to: '/events', permission: 'view_events' as const },
    { label: 'Bidding reservations', value: biddingReservations.length, icon: Gavel, to: '/bidding', permission: 'view_bidding' as const },
  ].filter((stat) => can(stat.permission))

  const activity = Array.from({ length: 7 }, (_, index) => {
    const day = new Date()
    day.setHours(0, 0, 0, 0)
    day.setDate(day.getDate() - (6 - index))
    const end = new Date(day)
    end.setDate(end.getDate() + 1)
    return {
      name: day.toLocaleDateString(undefined, { weekday: 'short' }),
      value: data.activity_logs.filter((log) => {
        const time = new Date(log.created_at).getTime()
        return time >= day.getTime() && time < end.getTime()
      }).length,
    }
  })

  return (
    <>
      <PageHeader title={data.guild.name} description={data.guild.description || 'Your guild at a glance.'} />
      {data.admin_view && (
        <Card className="mb-5">
          <h2 className="mb-3 font-semibold">Guild information</h2>
          <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2 lg:col-span-4">
              <dt className="text-muted">Guild</dt>
              <dd className="mt-1 font-medium">{data.guild.name}</dd>
              <dd className="mt-1 whitespace-pre-wrap text-muted">{data.guild.description || 'No description'}</dd>
            </div>
            <div>
              <dt className="text-muted">Status</dt>
              <dd className="mt-1"><Badge tone={data.guild.is_active === false ? 'danger' : 'success'}>{data.guild.is_active === false ? 'Disabled' : 'Active'}</Badge></dd>
            </div>
            <div>
              <dt className="text-muted">Created</dt>
              <dd className="mt-1">{formatDate(data.guild.created_at)}</dd>
            </div>
            <div>
              <dt className="text-muted">Guild Leader</dt>
              <dd className="mt-1">{leader ? memberName(leader.id) : 'Awaiting registration'}</dd>
            </div>
            <div>
              <dt className="text-muted">Members</dt>
              <dd className="mt-1">{data.guild_members.length}</dd>
            </div>
          </dl>
        </Card>
      )}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 2xl:grid-cols-6">
        {stats.map(({ label, value, icon: Icon, to }) => (
          <Link key={label} to={path(to)} className="rounded-[18px]">
            <Card className="h-full">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-light text-muted">{label}</span>
                <Icon size={17} className="text-muted" />
              </div>
              <p className="mt-3 text-3xl font-semibold">{value}</p>
            </Card>
          </Link>
        ))}
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        {can('view_raids') && <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">Raid readiness</h2>
            <Link to={path('/raids')} className="text-xs text-accent">View teams</Link>
          </div>
          <div className="space-y-4">
            {activeTeams.length === 0 && <p className="text-sm text-muted">No active raid teams.</p>}
            {activeTeams.map((team) => {
              const total = data.raid_parties.filter((party) => party.raid_team_id === team.id).length * 5
              const filled = data.party_members.filter((item) => item.raid_team_id === team.id).length
              return (
                <div key={team.id} className="flex items-center gap-4">
                  <ProgressRing value={total ? filled / total * 100 : 0} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{team.name}</p>
                    <p className="text-xs font-light text-muted">{filled} of {total} slots filled</p>
                  </div>
                </div>
              )
            })}
          </div>
        </Card>}

        {can('view_members') && <Card>
          <h2 className="mb-3 font-semibold">Members by role</h2>
          <RoleChart data={data.guild_master_data
            .filter((item) => item.category === 'combat_role')
            .sort((a, b) => a.sort_order - b.sort_order)
            .map((role) => ({
              name: role.label,
              value: data.characters.filter((character) => character.role === role.value).length,
            }))} />
        </Card>}

        <Card>
          <h2 className="mb-3 font-semibold">Guild activity</h2>
          <ActivityChart data={activity} />
        </Card>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        {can('view_announcements') && <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">Recent announcements</h2>
            <Link to={path('/announcements')} className="text-xs text-accent">View all</Link>
          </div>
          <div className="space-y-4">
            {!announcements.length && <EmptyState title="No announcements" />}
            {announcements.map((item) => (
              <article key={item.id} className="border-b border-border pb-4 last:border-0 last:pb-0">
                <div className="mb-1 flex items-center gap-2">
                  <Megaphone size={14} className="text-muted" />
                  <h3 className="text-sm font-medium">{item.title}</h3>
                  {item.pinned && <Pin size={13} className="text-accent" />}
                </div>
                <p className="line-clamp-2 text-sm font-light text-muted">{item.description}</p>
                  <p className="mt-1 text-xs text-muted">{formatDate(item.created_at)}</p>
              </article>
            ))}
          </div>
        </Card>}

        {can('view_events') && <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">Upcoming events</h2>
            <Link to={path('/events')} className="text-xs text-accent">View all</Link>
          </div>
          <div className="space-y-4">
            {!upcoming.length && <p className="text-sm text-muted">No upcoming events.</p>}
            {upcoming.slice(0, 5).map((event) => (
              <div key={event.id} className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">{event.title}</p>
                  <p className="mt-1 text-xs font-light text-muted">{formatDate(event.starts_at)}</p>
                </div>
                <Badge>{label('event_category', event.category)}</Badge>
              </div>
            ))}
          </div>
        </Card>}

        <Card>
          <h2 className="mb-4 font-semibold">Latest activity</h2>
          <div className="space-y-4">
            {!data.activity_logs.length && <p className="text-sm text-muted">No recent activity.</p>}
            {data.activity_logs.slice(0, 6).map((log) => (
              <div key={log.id} className="flex gap-3">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-secondary" />
                <div>
                  <p className="text-sm"><span className="font-medium">{memberName(log.member_id)}</span> · {log.action}</p>
                  <p className="mt-1 text-xs font-light text-muted">{formatDate(log.created_at)}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </>
  )
}
