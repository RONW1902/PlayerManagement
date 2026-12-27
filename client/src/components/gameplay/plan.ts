import {
  Crosshair, Flag, HeartPulse, MapPin, Shield, ShieldAlert, Skull,
  Sparkles, Swords, Target, TriangleAlert, Users, type LucideIcon,
} from 'lucide-react'
import type { GuildData, PinType } from '../../types/guild.ts'

export const pinStyles: Record<PinType, { icon: LucideIcon; color: string }> = {
  'Party Start': { icon: Users, color: '#5aa9f0' },
  Tank: { icon: Shield, color: '#4f8cff' },
  DPS: { icon: Swords, color: '#f08a4b' },
  Support: { icon: Sparkles, color: '#b18cf2' },
  Healer: { icon: HeartPulse, color: '#2fbf8a' },
  'Rally Point': { icon: Flag, color: '#f2b84b' },
  'Attack Target': { icon: Crosshair, color: '#ef6f8b' },
  Boss: { icon: Skull, color: '#e5484d' },
  Defense: { icon: ShieldAlert, color: '#38bdf8' },
  'Safe Zone': { icon: Target, color: '#84cc16' },
  Destination: { icon: MapPin, color: '#e879f9' },
  'Danger Zone': { icon: TriangleAlert, color: '#f97316' },
}

export function getPinStyle(type: PinType): { icon: LucideIcon; color: string } {
  return Object.prototype.hasOwnProperty.call(pinStyles, type)
    ? pinStyles[type]
    : { icon: MapPin, color: '#2fbf8a' }
}

export interface DraftPin {
  id: string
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

export interface DraftPath {
  id: string
  party_id: string | null
  name: string
  points: { x: number; y: number; instruction: string }[]
}

export interface DraftStep {
  title: string
  instruction: string
  party_id: string | null
  pin_id: string | null
  path_id: string | null
}

export interface PlanDraft {
  version: number
  raid_team_id: string | null
  notes: string
  parties: { party_id: string; color: string }[]
  pins: DraftPin[]
  paths: DraftPath[]
  instructions: { party_id: string | null; content: string }[]
  steps: DraftStep[]
}

export function createDraft(data: GuildData, strategyId: string): PlanDraft {
  const strategy = data.gameplay_strategies.find((item) => item.id === strategyId)!
  const savedParties = data.gameplay_strategy_parties.filter((item) => item.strategy_id === strategyId)
  const parties = data.raid_parties
    .filter((party) => party.raid_team_id === strategy.raid_team_id)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((party) => ({
      party_id: party.id,
      color: savedParties.find((item) => item.party_id === party.id)?.color ?? party.color,
    }))

  return {
    version: strategy.version,
    raid_team_id: strategy.raid_team_id,
    notes: strategy.notes,
    parties,
    pins: data.gameplay_pins.filter((pin) => pin.strategy_id === strategyId).map((pin) => ({
      id: pin.id,
      pin_type: pin.pin_type,
      label: pin.label,
      party_id: pin.party_id,
      description: pin.description,
      character_id: pin.character_id,
      sequence: pin.sequence,
      color: pin.color,
      x: pin.x,
      y: pin.y,
    })),
    paths: data.gameplay_movement_paths
      .filter((path) => path.strategy_id === strategyId)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((path) => ({
        id: path.id,
        party_id: path.party_id,
        name: path.name,
        points: data.gameplay_movement_points
          .filter((point) => point.path_id === path.id)
          .sort((a, b) => a.sort_order - b.sort_order)
          .map(({ x, y, instruction }) => ({ x, y, instruction })),
      })),
    instructions: data.gameplay_instructions
      .filter((item) => item.strategy_id === strategyId)
      .map(({ party_id, content }) => ({ party_id, content })),
    steps: data.gameplay_strategy_steps
      .filter((item) => item.strategy_id === strategyId)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(({ title, instruction, party_id, pin_id, path_id }) => ({
        title, instruction, party_id, pin_id, path_id,
      })),
  }
}
