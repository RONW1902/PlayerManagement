import {
  CalendarDays, Gavel, LayoutDashboard, Lightbulb, Map, Megaphone,
  MessagesSquare, Settings, Swords, UserRound, Users,
} from 'lucide-react'

import type { Permission } from '../../types/guild.ts'

export const navItems: { to: string; label: string; icon: typeof LayoutDashboard; permission?: Permission }[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/raids', label: 'Raid Teams', icon: Swords, permission: 'view_raids' },
  { to: '/gameplay', label: 'Gameplay', icon: Map, permission: 'view_gameplay' },
  { to: '/announcements', label: 'Announcements', icon: Megaphone, permission: 'view_announcements' },
  { to: '/bidding', label: 'Bidding Reservations', icon: Gavel, permission: 'view_bidding' },
  { to: '/members', label: 'Guild Members', icon: Users, permission: 'view_members' },
  { to: '/events', label: 'Events', icon: CalendarDays, permission: 'view_events' },
  { to: '/suggestions', label: 'Suggestions', icon: Lightbulb, permission: 'view_suggestions' },
  { to: '/forum', label: 'Forum', icon: MessagesSquare, permission: 'view_forum' },
  { to: '/profile', label: 'My Profile', icon: UserRound },
  { to: '/settings', label: 'Settings', icon: Settings },
]
