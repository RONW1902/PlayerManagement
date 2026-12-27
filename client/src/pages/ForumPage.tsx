import { useState, type FormEvent } from 'react'
import { Lock, MessageSquare, Pin, Plus, Trash2 } from 'lucide-react'
import { useGuild } from '../context/GuildProvider.tsx'
import { useFeedback } from '../components/ToastProvider.tsx'
import { Avatar, Badge, Button, Card, Dropdown, EmptyState, Field, Input, Modal, PageHeader, Textarea } from '../components/ui/index.ts'
import { formatDate } from '../utils/format.ts'

export default function ForumPage() {
  const { data, me, can, run, memberName } = useGuild()
  const { confirm } = useFeedback()
  const [creating, setCreating] = useState(false)
  const [viewing, setViewing] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)

  const topics = [...data.forum_topics].sort((a, b) =>
    Number(b.pinned) - Number(a.pinned) || b.last_activity_at.localeCompare(a.last_activity_at),
  )
  const topic = data.forum_topics.find((item) => item.id === viewing)
  const replies = topic
    ? data.forum_replies.filter((item) => item.topic_id === topic.id).sort((a, b) => a.created_at.localeCompare(b.created_at))
    : []

  async function create(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      await run('post', '/forum', { title, content }, 'Topic created')
      setCreating(false)
      setTitle('')
      setContent('')
    } catch {
      // The provider displays the error.
    } finally {
      setBusy(false)
    }
  }

  async function sendReply(event: FormEvent) {
    event.preventDefault()
    if (!topic) return
    setBusy(true)
    try {
      await run('post', `/forum/${topic.id}/replies`, { content: reply }, 'Reply posted')
      setReply('')
    } catch {
      // The provider displays the error.
    } finally {
      setBusy(false)
    }
  }

  async function removeTopic(id: string) {
    if (await confirm({ title: 'Delete topic', message: 'Delete this topic and all of its replies?', confirmLabel: 'Delete', danger: true })) {
      try {
        await run('delete', `/forum/${id}`, undefined, 'Topic deleted')
        setViewing(null)
      } catch {
        // The provider displays the error.
      }
    }
  }

  return (
    <>
      <PageHeader
        title="Forum"
        description="Discuss builds, strategies, and guild life with other members."
        actions={!data.admin_view && <Button onClick={() => setCreating(true)}><Plus size={16} />New topic</Button>}
      />
      <div className="space-y-4">
        {!topics.length && <EmptyState title="No topics yet" description="Start the first discussion." />}
        {topics.map((item) => {
          const count = data.forum_replies.filter((entry) => entry.topic_id === item.id).length
          return (
            <Card key={item.id} className="flex items-start justify-between gap-3">
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => { setViewing(item.id); setReply('') }}>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-semibold">{item.title}</h2>
                  {item.pinned && <Badge tone="success"><Pin size={12} />Pinned</Badge>}
                  {item.locked && <Badge><Lock size={12} />Locked</Badge>}
                </div>
                <p className="mt-2 line-clamp-2 text-sm font-light text-muted">{item.content}</p>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                  <span>{memberName(item.member_id)}</span>
                  <span className="flex items-center gap-1"><MessageSquare size={13} />{count} replies</span>
                  <span>Last activity {formatDate(item.last_activity_at)}</span>
                </div>
              </button>
              {can('forum') && (
                <Dropdown items={[
                  {
                    label: item.pinned ? 'Unpin' : 'Pin',
                    onClick: () => void run('patch', `/forum/${item.id}`, { pinned: !item.pinned }).catch(() => undefined),
                  },
                  {
                    label: item.locked ? 'Unlock' : 'Lock',
                    onClick: () => void run('patch', `/forum/${item.id}`, { locked: !item.locked }).catch(() => undefined),
                  },
                  { label: 'Delete', danger: true, onClick: () => void removeTopic(item.id) },
                ]} />
              )}
            </Card>
          )
        })}
      </div>

      {topic && (
        <Modal title={topic.title} onClose={() => setViewing(null)} wide>
          <div className="flex items-center gap-2">
            <Avatar name={memberName(topic.member_id)} />
            <div>
              <p className="text-sm font-medium">{memberName(topic.member_id)}</p>
              <p className="text-xs text-muted">{formatDate(topic.created_at)}</p>
            </div>
          </div>
          <p className="mt-4 whitespace-pre-wrap text-sm leading-6">{topic.content}</p>
          <div className="mt-6 space-y-4 border-t border-border pt-5">
            <h3 className="font-semibold">{replies.length} replies</h3>
            {replies.map((item) => (
              <div key={item.id} className="flex gap-3 rounded-xl border border-border p-3">
                <Avatar name={memberName(item.member_id)} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{memberName(item.member_id)}</p>
                  <p className="text-xs text-muted">{formatDate(item.created_at)}</p>
                  <p className="mt-2 whitespace-pre-wrap text-sm">{item.content}</p>
                </div>
                {can('forum') && (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Delete reply"
                    onClick={async () => {
                      if (await confirm({ title: 'Delete reply', message: 'Delete this reply?', confirmLabel: 'Delete', danger: true })) {
                        await run('delete', `/forum/${topic.id}/replies/${item.id}`, undefined, 'Reply deleted').catch(() => undefined)
                      }
                    }}
                  ><Trash2 size={15} /></Button>
                )}
              </div>
            ))}
          </div>
          {topic.locked ? (
            <p className="mt-5 text-sm text-muted">This topic is locked.</p>
          ) : !data.admin_view && (
            <form onSubmit={sendReply} className="mt-5 space-y-3">
              <Field label={`Reply as ${memberName(me.id)}`}>
                <Textarea required maxLength={3000} value={reply} onChange={(e) => setReply(e.target.value)} />
              </Field>
              <div className="flex justify-end"><Button type="submit" disabled={busy}>Post reply</Button></div>
            </form>
          )}
        </Modal>
      )}

      {creating && (
        <Modal title="New topic" onClose={() => setCreating(false)}>
          <form onSubmit={create} className="space-y-4">
            <Field label="Title"><Input required maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
            <Field label="Content"><Textarea required rows={5} maxLength={5000} value={content} onChange={(e) => setContent(e.target.value)} /></Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setCreating(false)}>Cancel</Button>
              <Button type="submit" disabled={busy}>Create topic</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
