import { useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { useGuild } from '../context/GuildProvider.tsx'
import { useFeedback } from '../components/ToastProvider.tsx'
import { Badge, Button, Card, Dropdown, EmptyState, Field, Input, Modal, PageHeader, Textarea } from '../components/ui/index.ts'
import type { Suggestion } from '../types/guild.ts'

export default function SuggestionsPage() {
  const { data, can, run } = useGuild()
  const { confirm } = useFeedback()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const suggestions = [...data.suggestions].sort((a, b) => b.created_on.localeCompare(a.created_on))

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      await run('post', '/suggestions', { title, message }, 'Anonymous suggestion submitted')
      setOpen(false)
      setTitle('')
      setMessage('')
    } catch {
      // The provider displays the error.
    } finally {
      setBusy(false)
    }
  }

  async function remove(item: Suggestion) {
    if (await confirm({ title: 'Delete suggestion', message: `Delete "${item.title}"?`, confirmLabel: 'Delete', danger: true })) {
      await run('delete', `/suggestions/${item.id}`, undefined, 'Suggestion deleted').catch(() => undefined)
    }
  }

  return (
    <>
      <PageHeader
        title="Suggestions"
        description="Share ideas anonymously. Your identity is not stored with your suggestion."
        actions={!data.admin_view && <Button onClick={() => setOpen(true)}><Plus size={16} />New suggestion</Button>}
      />
      {!suggestions.length ? <EmptyState title="No suggestions yet" /> : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {suggestions.map((item) => (
            <Card key={item.id}>
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-semibold">{item.title}</h2>
                {can('suggestions') && (
                  <Dropdown items={[
                    {
                      label: item.status === 'New' ? 'Mark as reviewed' : 'Mark as new',
                      onClick: () => void run('patch', `/suggestions/${item.id}`, {
                        status: item.status === 'New' ? 'Reviewed' : 'New',
                      }, 'Suggestion updated').catch(() => undefined),
                    },
                    { label: 'Delete', danger: true, onClick: () => void remove(item) },
                  ]} />
                )}
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm font-light text-muted">{item.message}</p>
              <div className="mt-4 flex items-center justify-between gap-2">
                <span className="text-xs text-muted">Anonymous · {item.created_on}</span>
                <Badge tone={item.status === 'Reviewed' ? 'success' : 'default'}>{item.status}</Badge>
              </div>
            </Card>
          ))}
        </div>
      )}
      {open && (
        <Modal title="New anonymous suggestion" onClose={() => setOpen(false)}>
          <form onSubmit={submit} className="space-y-4">
            <Field label="Title"><Input required maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
            <Field label="Message"><Textarea required rows={5} maxLength={3000} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={busy}>{busy ? 'Submitting...' : 'Submit anonymously'}</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
