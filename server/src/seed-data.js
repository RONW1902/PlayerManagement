import { randomUUID, createHash } from 'node:crypto'
import { deflateSync } from 'node:zlib'
import { tables } from './models/guild.js'
import { defaultMasterData, defaultRoles } from './defaults.js'

export const partyColors = ['#2fbf8a', '#f2b84b', '#5aa9f0', '#ef6f8b', '#b18cf2', '#f08a4b']

function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) {
    crc ^= byte
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

function createMapImage(variant) {
  const width = 960
  const height = 640
  const raw = Buffer.alloc((width * 3 + 1) * height)
  const trees = Array.from({ length: 90 }, (_, i) => ({
    x: (i * 197 + variant * 83) % width,
    y: (i * 113 + variant * 47) % height,
    r: 10 + ((i * 7) % 17),
  }))

  for (let y = 0; y < height; y++) {
    const offset = y * (width * 3 + 1)
    for (let x = 0; x < width; x++) {
      const noise = ((x * 31 + y * 17 + ((x * y) % 13)) % 11) - 5
      let rgb = variant === 0 ? [65, 91, 65] : [75, 70, 82]
      const river = 690 + Math.sin(y / 90) * 65
      if (Math.abs(x - river) < 35) rgb = [48, 91, 112]

      const roadY = 340 + Math.sin(x / 150) * 70
      const roadX = 300 + Math.sin(y / 120) * 45
      const bridge = Math.abs(y - roadY) < 18
      if (bridge || Math.abs(x - roadX) < 16) {
        rgb = Math.abs(x - river) < 45 ? [139, 111, 78] : [139, 132, 101]
      }

      for (const tree of trees) {
        const d = (x - tree.x) ** 2 + (y - tree.y) ** 2
        if (d < tree.r ** 2 && Math.abs(y - roadY) > 30 && Math.abs(x - roadX) > 28 && Math.abs(x - river) > 50) {
          rgb = variant === 0
            ? (d < (tree.r * 0.55) ** 2 ? [83, 119, 73] : [43, 72, 51])
            : (d < (tree.r * 0.55) ** 2 ? [111, 101, 116] : [53, 49, 65])
          break
        }
      }

      const arena = ((x - 510) / 125) ** 2 + ((y - 180) / 100) ** 2
      if (arena < 1) rgb = arena > 0.86 ? [166, 153, 123] : [112, 108, 96]
      const camp = ((x - 160) / 85) ** 2 + ((y - 510) / 65) ** 2
      if (camp < 1) rgb = camp > 0.85 ? [151, 137, 105] : [103, 105, 82]

      if (x < 12 || y < 12 || x >= width - 12 || y >= height - 12) rgb = [43, 43, 40]

      const p = offset + 1 + x * 3
      raw[p] = Math.max(0, Math.min(255, rgb[0] + noise))
      raw[p + 1] = Math.max(0, Math.min(255, rgb[1] + noise))
      raw[p + 2] = Math.max(0, Math.min(255, rgb[2] + noise))
    }
  }

  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 2
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

export function createSeedData({
  guildName = 'Valhalla Knights',
  usernameSuffix = '',
  defaults = { roles: defaultRoles, master_data: defaultMasterData },
} = {}) {
  const data = Object.fromEntries(tables.map((table) => [table, []]))
  const files = new Map()
  const guildId = randomUUID()
  const now = Date.now()
  const time = (hours = 0) => new Date(now + hours * 3600000).toISOString()

  function add(table, values) {
    const row = {
      id: randomUUID(),
      guild_id: guildId,
      ...(table === 'suggestions' ? { created_on: time().slice(0, 10) } : { created_at: time(-24) }),
      ...values,
    }
    data[table].push(row)
    return row
  }

  data.guilds.push({
    id: guildId,
    guild_id: guildId,
    name: guildName,
    description: 'A Ragnarok guild dedicated to MVP hunts, guild wars, and helping every adventurer grow.',
    revision: 0,
    is_active: true,
    created_at: time(-24 * 90),
  })

  for (const { id: _id, ...role } of defaults.roles) add('guild_roles', structuredClone(role))
  for (const { id: _id, ...item } of defaults.master_data) add('guild_master_data', structuredClone(item))
  // Sample records need their original categories even if platform defaults changed.
  for (const item of defaultMasterData) {
    if (!data.guild_master_data.some((entry) => entry.category === item.category && entry.value === item.value)) {
      add('guild_master_data', { ...item })
    }
  }

  const roster = [
    ['Siegfried', 'guild_master', 'Lord Knight', 'Tank', 99],
    ['Seraphina', 'vice_guild_master', 'High Priest', 'Healer', 99],
    ['Arcturus', 'officer', 'High Wizard', 'DPS', 98],
    ['Lyra', 'member', 'Sniper', 'DPS', 96],
    ['Kage', 'member', 'Assassin Cross', 'DPS', 97],
    ['Alaric', 'member', 'Knight', 'Tank', 89],
    ['Mirelle', 'member', 'Creator', 'Support', 95],
    ['Finnian', 'member', 'Clown', 'Support', 92],
    ['Orion', 'member', 'Champion', 'DPS', 99],
    ['Elowen', 'member', 'Wizard', 'DPS', 87],
    ['Thorne', 'officer', 'Paladin', 'Tank', 98],
    ['Nyssa', 'member', 'Priest', 'Healer', 84],
    ['Rowan', 'member', 'Hunter', 'DPS', 80],
    ['Celeste', 'member', 'Gypsy', 'Support', 93],
    ['Darius', 'member', 'Crusader', 'Tank', 91],
    ['Isolde', 'member', 'Professor', 'Support', 96],
    ['Ragnar', 'member', 'Whitesmith', 'DPS', 94],
    ['Aurelia', 'member', 'High Priest', 'Healer', 97],
    ['Vesper', 'member', 'Stalker', 'DPS', 90],
    ['Bram', 'member', 'Monk', 'DPS', 78],
  ]

  const members = []
  const characters = []
  roster.forEach(([name, guildRank, job, role, level], i) => {
    const username = name.toLowerCase() + usernameSuffix
    let userId = null
    if (i < 4) {
      userId = randomUUID()
      data.users.push({
        id: userId,
        guild_id: guildId,
        username,
        email: `${username}@ragnarok.example`,
        created_at: time(-24 * 60),
      })
    }
    const member = add('guild_members', {
      user_id: userId,
      username,
      guild_rank: guildRank,
      discord: i % 3 === 0 ? `${name.toLowerCase()}#${1000 + i}` : '',
      is_online: i < 11,
      joined_at: time(-24 * (80 - i * 3)).slice(0, 10),
    })
    members.push(member)
    characters.push(add('characters', {
      member_id: member.id,
      name,
      level,
      job,
      role,
      bio: `${job} of ${guildName}. Ready for the next expedition.`,
    }))
  })

  const teamDefinitions = [
    { name: 'Moonlight Flower Hunters', description: 'Weekly MVP hunt in Payon Forest.', parties: 3, count: 12 },
    { name: 'Prontera Defenders', description: 'War of Emperium defense team.', parties: 3, count: 15 },
    { name: 'Glast Heim Expedition', description: 'Instance dungeon and leveling group.', parties: 2, count: 6 },
  ]
  const teams = []
  const partiesByTeam = []
  teamDefinitions.forEach((definition, ti) => {
    const team = add('raid_teams', {
      name: definition.name,
      description: definition.description,
      is_active: ti !== 2,
      created_at: time(-48 + ti),
    })
    teams.push(team)
    const parties = []
    for (let p = 0; p < definition.parties; p++) {
      const party = add('raid_parties', {
        raid_team_id: team.id,
        name: `Party ${p + 1}`,
        color: partyColors[p],
        sort_order: p,
      })
      parties.push(party)
      for (let s = 0; s < 5; s++) {
        const index = p * 5 + s
        if (index < definition.count) {
          const character = characters[(index + ti * 4) % characters.length]
          add('party_members', {
            raid_team_id: team.id,
            party_id: party.id,
            character_id: character.id,
            slot_index: s + 1,
          })
        }
      }
    }
    partiesByTeam.push(parties)
  })

  ;['Payon Forest', 'Glast Heim Ruins'].forEach((name, mi) => {
    const image = createMapImage(mi)
    const mapId = randomUUID()
    const imagePath = `${guildId}/${mapId}.png`
    files.set(imagePath, { buffer: image, contentType: 'image/png' })
    add('gameplay_maps', {
      id: mapId,
      name,
      image_path: imagePath,
      mime_type: 'image/png',
      file_size: image.length,
      width: 960,
      height: 640,
      created_at: time(-30 + mi),
    })
    const parties = partiesByTeam[mi]
    const teamAssignments = data.party_members.filter((pm) => pm.raid_team_id === teams[mi].id)

    ;['Plan A - Primary', 'Plan B - Alternative', 'Plan C - Emergency'].forEach((planName, pi) => {
      const strategy = add('gameplay_strategies', {
        map_id: mapId,
        raid_team_id: teams[mi].id,
        name: planName,
        is_default: pi === 0,
        notes: pi === 2
          ? 'Retreat to the southwest camp if the healers run low on SP.'
          : 'Wait for the main tank to establish aggro before engaging.',
        version: 1,
        created_at: time(-20 + pi),
      })
      parties.forEach((party, p) => {
        add('gameplay_strategy_parties', { strategy_id: strategy.id, party_id: party.id, color: partyColors[p] })
        add('gameplay_instructions', {
          strategy_id: strategy.id,
          party_id: party.id,
          content: [
            'Hold the front line and keep the boss facing away from the group.',
            'Control adds and support the main tank with healing.',
            'Watch the eastern bridge and intercept reinforcements.',
          ][p],
        })
      })

      const start = add('gameplay_pins', {
        strategy_id: strategy.id, pin_type: 'Party Start', label: 'Starting camp',
        party_id: parties[0].id, description: 'Gather and apply buffs.',
        character_id: teamAssignments[0]?.character_id ?? null,
        sequence: 1, color: null, x: 0.17, y: 0.8,
      })
      const boss = add('gameplay_pins', {
        strategy_id: strategy.id, pin_type: 'Boss', label: mi === 0 ? 'Moonlight Flower' : 'Dark Lord',
        party_id: null, description: 'Move out of ground attacks immediately.',
        character_id: null, sequence: 3, color: null, x: 0.53, y: 0.28,
      })
      add('gameplay_pins', {
        strategy_id: strategy.id, pin_type: pi === 2 ? 'Safe Zone' : 'Rally Point',
        label: pi === 2 ? 'Emergency regroup' : 'Central rally',
        party_id: parties[1].id, description: 'Regroup here before the next phase.',
        character_id: null, sequence: 2, color: null, x: 0.33, y: 0.52,
      })
      add('gameplay_pins', {
        strategy_id: strategy.id, pin_type: 'Defense', label: 'Bridge watch',
        party_id: parties[2].id, description: 'Prevent reinforcements from crossing.',
        character_id: null, sequence: null, color: null, x: 0.72, y: 0.53,
      })

      const path = add('gameplay_movement_paths', {
        strategy_id: strategy.id, party_id: parties[0].id, name: 'Main advance', sort_order: 0,
      })
      const points = pi === 1
        ? [[0.17, 0.8, 'Leave camp'], [0.16, 0.3, 'Follow the western edge'], [0.5, 0.3, 'Engage the boss']]
        : pi === 2
          ? [[0.53, 0.3, 'Disengage'], [0.34, 0.55, 'Regroup'], [0.17, 0.8, 'Return to camp']]
          : [[0.17, 0.8, 'Leave camp'], [0.32, 0.55, 'Rally at the crossroads'], [0.52, 0.3, 'Engage the boss']]
      points.forEach(([x, y, instruction], index) => {
        add('gameplay_movement_points', {
          strategy_id: strategy.id, path_id: path.id, sort_order: index, x, y, instruction,
        })
      })
      const second = add('gameplay_movement_paths', {
        strategy_id: strategy.id, party_id: parties[1].id, name: 'Support advance', sort_order: 1,
      })
      ;[[0.24, 0.86], [0.43, 0.65], [0.57, 0.39]].forEach(([x, y], index) => {
        add('gameplay_movement_points', {
          strategy_id: strategy.id, path_id: second.id, sort_order: index, x, y,
          instruction: index === 2 ? 'Set up healing positions.' : 'Stay behind the front line.',
        })
      })

      add('gameplay_strategy_steps', {
        strategy_id: strategy.id, sort_order: 0, title: 'Gather and buff',
        instruction: 'All parties gather at the starting camp and apply buffs.',
        party_id: parties[0].id, pin_id: start.id, path_id: null,
      })
      add('gameplay_strategy_steps', {
        strategy_id: strategy.id, sort_order: 1, title: 'Advance',
        instruction: 'Party 1 follows the main route.',
        party_id: parties[0].id, pin_id: null, path_id: path.id,
      })
      add('gameplay_strategy_steps', {
        strategy_id: strategy.id, sort_order: 2, title: 'Engage the boss',
        instruction: 'Tanks establish aggro. DPS spread out and healers remain at range.',
        party_id: null, pin_id: boss.id, path_id: null,
      })
    })
  })

  const announcements = [
    ['Welcome to the new guild season', 'Check your raid assignments and update your profile before the weekend.', 'General', true, null],
    ['Moonlight Flower hunt', 'Meet at Payon Forest. Bring healing supplies and arrive ten minutes early.', 'Raid Schedule', false, 20],
    ['War of Emperium preparations', 'Prontera Defenders will hold the eastern castle. Confirm your attendance.', 'Guild Events', false, 48],
    ['Card bidding is open', 'The Moonlight Flower Card is available for internal guild points.', 'Updates', false, null],
  ]
  announcements.forEach(([title, description, category, pinned, hours], i) => {
    add('announcements', {
      title, description, category, pinned,
      event_at: hours === null ? null : time(hours),
      author_id: members[i % 3].id,
      created_at: time(-3 - i * 5),
      updated_at: time(-3 - i * 5),
    })
  })

  const reservations = [
    ['Card', 'Moonlight Flower Card', 'A rare card dropped during the Payon Forest hunt.', 1, 3],
    ['Armor', 'Valkyrie Shield', 'Needed for the next guild war.', 1, 4],
    ['Weapon', 'Gungnir', 'A legendary spear recovered from the Glast Heim expedition.', 1, 3],
    ['Accessory', 'Clip [1]', 'Starter accessory for guild members.', 2, 4],
  ]
  reservations.forEach(([category, item_name, description, quantity, member], i) => {
    add('bidding_entries', {
      category, item_name, description, quantity,
      member_id: members[member].id,
      created_at: time(-4 - i),
    })
  })

  const events = [
    ['Moonlight Flower MVP Hunt', 'Gather in Payon Forest for the weekly MVP hunt.', 20, 'MVP Hunt', 15, 0],
    ['War of Emperium', 'Defend the Prontera castle with the defense team.', 48, 'Guild War', 20, 1],
    ['Weekly Guild Meeting', 'Review raid performance and plan next week.', 72, 'Guild Meeting', 30, null],
    ['Glast Heim Instance', 'Clear the instance together and share equipment.', 96, 'Instance Dungeon', 10, 2],
  ]
  events.forEach(([title, description, hours, category, max_participants, ti], i) => {
    const event = add('events', {
      title, description, starts_at: time(hours), category, max_participants,
      raid_team_id: ti === null ? null : teams[ti].id,
      created_by: members[0].id,
    })
    members.slice(0, 5 + i).forEach((member) => {
      add('event_participants', { event_id: event.id, member_id: member.id, attendance: 'Registered' })
    })
  })

  add('suggestions', {
    title: 'Beginner-friendly dungeon runs',
    message: 'Could we organize a weekly dungeon run for members below level 90?',
    status: 'New',
  })
  add('suggestions', {
    title: 'Share equipment guides',
    message: 'A pinned forum topic with recommended equipment for each class would help new members.',
    status: 'Reviewed',
  })

  const topic = add('forum_topics', {
    member_id: members[0].id,
    title: 'Guild rules and raid etiquette',
    content: 'Respect every member, follow the raid leader, and use the internal bidding system for shared loot.',
    pinned: true, locked: false, last_activity_at: time(-2),
  })
  add('forum_replies', {
    topic_id: topic.id, member_id: members[3].id,
    content: 'Thanks! Looking forward to the next hunt.', created_at: time(-2),
  })
  const topic2 = add('forum_topics', {
    member_id: members[4].id,
    title: 'Best builds for Assassin Cross',
    content: 'What equipment are you using for Katar and dual-dagger builds?',
    pinned: false, locked: false, last_activity_at: time(-6),
  })
  add('forum_replies', {
    topic_id: topic2.id, member_id: members[2].id,
    content: 'Bring a Creator for support if you are farming in Glast Heim.', created_at: time(-6),
  })

  ;[
    [0, 'Created raid team Moonlight Flower Hunters', -8],
    [1, 'Opened bidding for Moonlight Flower Card', -5],
    [2, 'Published a new strategy for Payon Forest', -3],
    [3, 'Registered for Moonlight Flower MVP Hunt', -1],
  ].forEach(([i, action, hours]) => {
    add('activity_logs', { member_id: members[i].id, action, created_at: time(hours) })
  })

  return { data, files, guildId }
}
