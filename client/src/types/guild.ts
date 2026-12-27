export type Rank = string
export type Role = string
export const accessModules = [
  { key: 'members', label: 'Guild Members' },
  { key: 'raids', label: 'Raid Teams' },
  { key: 'gameplay', label: 'Gameplay' },
  { key: 'announcements', label: 'Announcements' },
  { key: 'events', label: 'Events' },
  { key: 'bidding', label: 'Bidding' },
  { key: 'forum', label: 'Forum' },
  { key: 'suggestions', label: 'Suggestions' },
] as const
export type AccessModule = typeof accessModules[number]['key']
export type Permission = AccessModule | `view_${AccessModule}` | 'settings'

export const masterCategories = [
  { key: 'job', label: 'Classes / jobs' },
  { key: 'combat_role', label: 'Combat roles' },
  { key: 'announcement_category', label: 'Announcement categories' },
  { key: 'event_category', label: 'Event categories' },
  { key: 'pin_type', label: 'Gameplay pin types' },
  { key: 'bidding_category', label: 'Bidding categories' },
] as const
export type MasterCategory = typeof masterCategories[number]['key']

export interface MasterOption {
  value: string
  label: string
}

interface Base {
  id: string
  guild_id: string
  created_at: string
}

export interface Guild {
  id: string
  guild_id: string
  name: string
  is_active?: boolean
  description: string
  revision: number
  created_at: string
}
export interface Member extends Base {
  user_id: string | null
  username: string
  guild_rank: Rank
  discord: string
  is_online: boolean
  joined_at: string
}
export interface Character extends Base {
  member_id: string
  name: string
  level: number
  job: string
  role: Role
  bio: string
}
export interface Invitation extends Base {
  guild_rank: Rank
  member_id: string | null
  created_by: string | null
  expires_at: string
  used_at: string | null
  token?: string
}
export interface RaidTeam extends Base {
  name: string
  description: string
  is_active: boolean
}
export interface RaidParty extends Base {
  raid_team_id: string
  name: string
  color: string
  sort_order: number
}
export interface PartyMember extends Base {
  raid_team_id: string
  party_id: string
  character_id: string
  slot_index: number
}
export interface Announcement extends Base {
  title: string
  description: string
  event_at: string | null
  category: string
  pinned: boolean
  author_id: string | null
  updated_at: string
}
export interface BiddingEntry extends Base {
  category: string
  item_name: string
  member_id: string | null
  description: string
  quantity: number
}
export interface GuildEvent extends Base {
  title: string
  description: string
  starts_at: string
  category: string
  max_participants: number
  raid_team_id: string | null
  created_by: string | null
}
export interface EventParticipant extends Base {
  event_id: string
  member_id: string
  attendance: 'Registered' | 'Present' | 'Absent'
}
export interface ActivityLog extends Base {
  member_id: string | null
  action: string
}
export interface GameMap extends Base {
  name: string
  image_path: string
  mime_type: string
  file_size: number
  width: number
  height: number
}
export interface Strategy extends Base {
  map_id: string
  raid_team_id: string | null
  name: string
  is_default: boolean
  notes: string
  version: number
}
export interface StrategyParty extends Base {
  strategy_id: string
  party_id: string
  color: string
}
export type PinType = string
export interface GamePin extends Base {
  strategy_id: string
  pin_type: PinType
  label: string
  party_id: string | null
  description: string
  character_id: string | null
  sequence: number | null
  color: string | null
  x: number
  y: number
}
export interface MovementPath extends Base {
  strategy_id: string
  party_id: string | null
  name: string
  sort_order: number
}
export interface MovementPoint extends Base {
  strategy_id: string
  path_id: string
  sort_order: number
  x: number
  y: number
  instruction: string
}
export interface StrategyStep extends Base {
  strategy_id: string
  sort_order: number
  title: string
  instruction: string
  party_id: string | null
  pin_id: string | null
  path_id: string | null
}
export interface StrategyInstruction extends Base {
  strategy_id: string
  party_id: string | null
  content: string
}
export interface Suggestion {
  id: string
  guild_id: string
  title: string
  message: string
  status: 'New' | 'Reviewed'
  created_on: string
}
export interface ForumTopic extends Base {
  member_id: string | null
  title: string
  content: string
  pinned: boolean
  locked: boolean
  last_activity_at: string
}
export interface ForumReply extends Base {
  topic_id: string
  member_id: string | null
  content: string
}
export interface GuildRole {
  id: string
  key: Rank
  name: string
  level: number
  permissions: Permission[]
}

export interface MasterData {
  id: string
  category: MasterCategory
  value: string
  label: string
  sort_order: number
  is_active: boolean
}

export interface GuildData {
  guild: Guild
  guilds: { id: string; name: string }[]
  current_member_id: string
  current_permissions: Permission[]
  admin_view?: boolean
  guild_roles: GuildRole[]
  guild_master_data: MasterData[]
  guild_members: Member[]
  characters: Character[]
  invitations: Invitation[]
  raid_teams: RaidTeam[]
  raid_parties: RaidParty[]
  party_members: PartyMember[]
  announcements: Announcement[]
  bidding_entries: BiddingEntry[]
  events: GuildEvent[]
  event_participants: EventParticipant[]
  activity_logs: ActivityLog[]
  gameplay_maps: GameMap[]
  gameplay_strategies: Strategy[]
  gameplay_strategy_parties: StrategyParty[]
  gameplay_pins: GamePin[]
  gameplay_movement_paths: MovementPath[]
  gameplay_movement_points: MovementPoint[]
  gameplay_strategy_steps: StrategyStep[]
  gameplay_instructions: StrategyInstruction[]
  suggestions: Suggestion[]
  forum_topics: ForumTopic[]
  forum_replies: ForumReply[]
  image_urls: Record<string, string>
}

export interface ImageUpload {
  content_type: 'image/png' | 'image/jpeg' | 'image/webp'
  data: string
  preview: string
}

export const rankLabels: Record<string, string> = {
  guild_master: 'Guild Master',
  vice_guild_master: 'Vice Guild Master',
  officer: 'Officer',
  member: 'Member',
}
