export const modules = [
  'members', 'raids', 'gameplay', 'announcements', 'events',
  'bidding', 'forum', 'suggestions',
]

export const viewPermissions = modules.map((module) => `view_${module}`)
export const assignablePermissions = [...viewPermissions, ...modules]
export const leaderPermissions = [...assignablePermissions, 'settings']

export const defaultRoles = [
  { key: 'guild_master', name: 'Guild Master', level: 100, permissions: assignablePermissions },
  {
    key: 'vice_guild_master', name: 'Vice Guild Master', level: 20,
    permissions: [...viewPermissions, ...modules],
  },
  {
    key: 'officer', name: 'Officer', level: 10,
    permissions: [...viewPermissions, 'raids', 'gameplay', 'announcements', 'events', 'forum', 'suggestions'],
  },
  { key: 'member', name: 'Member', level: 0, permissions: [...viewPermissions] },
]

const lists = {
  job: [
    'Knight', 'Lord Knight', 'Crusader', 'Paladin', 'High Priest', 'Priest',
    'Wizard', 'High Wizard', 'Sage', 'Professor', 'Hunter', 'Sniper',
    'Assassin', 'Assassin Cross', 'Rogue', 'Stalker', 'Alchemist', 'Creator',
    'Bard', 'Clown', 'Dancer', 'Gypsy', 'Monk', 'Champion', 'Blacksmith',
    'Whitesmith', 'Novice',
  ],
  combat_role: ['Tank', 'DPS', 'Support', 'Healer'],
  announcement_category: ['General', 'Guild Events', 'Raid Schedule', 'Important Notices', 'Updates'],
  event_category: ['MVP Hunt', 'Dungeon Raid', 'Guild War', 'Instance Dungeon', 'Guild Meeting', 'Other'],
  pin_type: [
    'Party Start', 'Tank', 'DPS', 'Support', 'Healer', 'Rally Point',
    'Attack Target', 'Boss', 'Defense', 'Safe Zone', 'Destination', 'Danger Zone',
  ],
  bidding_category: ['Accessory', 'Weapon', 'Armor', 'Garment', 'Card', 'Other'],
}

export const masterCategories = Object.keys(lists)

export const masterReferences = {
  job: [['characters', 'job']],
  combat_role: [['characters', 'role']],
  announcement_category: [['announcements', 'category']],
  event_category: [['events', 'category']],
  pin_type: [['gameplay_pins', 'pin_type']],
  bidding_category: [['bidding_entries', 'category']],
}

export const defaultMasterData = Object.entries(lists).flatMap(([category, values]) =>
  values.map((value, index) => ({
    category,
    value,
    label: value,
    sort_order: index,
    is_active: true,
  })),
)
