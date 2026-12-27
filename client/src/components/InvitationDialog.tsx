import { useState, type FormEvent } from 'react'
import { Copy } from 'lucide-react'
import { useGuild } from '../context/GuildProvider.tsx'
import { useFeedback } from './ToastProvider.tsx'
import { Button, Field, Input, Modal, Select } from './ui/index.ts'
import type { Invitation, Rank } from '../types/guild.ts'

export function InvitationDialog({ memberId = '', onClose }: { memberId?: string; onClose: () => void }) {
  const { data, me, run, memberName, rankName } = useGuild()
  const { toast } = useFeedback()
  const [selectedMember, setSelectedMember] = useState(memberId)
  const [rank, setRank] = useState<Rank>('member')
  const [days, setDays] = useState(7)
  const [invitation, setInvitation] = useState<Invitation | null>(null)
  const [busy, setBusy] = useState(false)

  const ranks: Rank[] = me.guild_rank === 'guild_master'
    ? [...data.guild_roles]
        .filter((role) => role.key !== 'guild_master')
        .sort((a, b) => a.level - b.level)
        .map((role) => role.key)
    : []

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      const created = await run<Invitation>('post', '/invitations', {
        guild_rank: rank,
        member_id: selectedMember || null,
        expires_days: days,
      }, 'Invitation created')
      setInvitation(created)
    } catch {
      // The provider displays the error.
    } finally {
      setBusy(false)
    }
  }

  const link = invitation?.token
    ? `${window.location.origin}/register?invite=${encodeURIComponent(invitation.token)}`
    : ''

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      toast('Copied to clipboard')
    } catch {
      toast('Could not copy. Select and copy the text manually.', 'error')
    }
  }

  return (
    <Modal title="Invite a member" onClose={onClose}>
      {invitation ? (
        <div className="space-y-4">
          <p className="text-sm text-muted">This invitation can be used once. Copy it now; the code will not be shown again.</p>
          <Field label="Invitation code">
            <div className="flex gap-2">
              <Input readOnly value={invitation.token ?? ''} />
              <Button variant="secondary" size="icon" aria-label="Copy invitation code" onClick={() => void copy(invitation.token ?? '')}><Copy size={16} /></Button>
            </div>
          </Field>
          <Field label="Registration link">
            <div className="flex gap-2">
              <Input readOnly value={link} />
              <Button variant="secondary" size="icon" aria-label="Copy registration link" onClick={() => void copy(link)}><Copy size={16} /></Button>
            </div>
          </Field>
          <div className="flex justify-end"><Button onClick={onClose}>Done</Button></div>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Existing roster member">
            <Select value={selectedMember} onChange={(event) => setSelectedMember(event.target.value)}>
              <option value="">New member</option>
              {data.guild_members
                .filter((member) => !member.user_id && me.guild_rank === 'guild_master' && member.guild_rank !== 'guild_master')
                .map((member) => <option key={member.id} value={member.id}>{memberName(member.id)}</option>)}
            </Select>
          </Field>
          <Field label="Guild rank">
            <Select value={rank} onChange={(event) => setRank(event.target.value as Rank)}>
              {ranks.map((item) => <option key={item} value={item}>{rankName(item)}</option>)}
            </Select>
          </Field>
          <Field label="Expires in days">
            <Input type="number" min={1} max={30} required value={days} onChange={(event) => setDays(Number(event.target.value))} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? 'Creating...' : 'Create invitation'}</Button>
          </div>
        </form>
      )}
    </Modal>
  )
}
