import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { CheckCircle2, X, XCircle } from 'lucide-react'
import { Modal } from './ui/Modal.tsx'
import { Button } from './ui/Button.tsx'

interface Toast {
  id: number
  message: string
  type: 'success' | 'error'
}

interface Confirmation {
  title: string
  message: string
  confirmLabel?: string
  danger?: boolean
}

interface FeedbackContext {
  toast: (message: string, type?: 'success' | 'error') => void
  confirm: (options: Confirmation) => Promise<boolean>
}

const Context = createContext<FeedbackContext | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const resolver = useRef<((value: boolean) => void) | null>(null)
  const counter = useRef(0)

  const toast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    const id = ++counter.current
    setToasts((items) => [...items, { id, message, type }])
    window.setTimeout(() => {
      setToasts((items) => items.filter((item) => item.id !== id))
    }, 4000)
  }, [])

  const confirm = useCallback((options: Confirmation) => {
    resolver.current?.(false)
    setConfirmation(options)
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve
    })
  }, [])

  function finish(value: boolean) {
    resolver.current?.(value)
    resolver.current = null
    setConfirmation(null)
  }

  return (
    <Context.Provider value={{ toast, confirm }}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-[100] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2">
        {toasts.map((item) => (
          <div key={item.id} className="surface pointer-events-auto flex items-center gap-3 !p-4">
            {item.type === 'success'
              ? <CheckCircle2 size={18} className="shrink-0 text-accent" />
              : <XCircle size={18} className="shrink-0 text-danger" />}
            <span className="flex-1">{item.message}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToasts((items) => items.filter((toastItem) => toastItem.id !== item.id))}
            >
              <X size={16} className="text-muted" />
            </button>
          </div>
        ))}
      </div>
      {confirmation && (
        <Modal title={confirmation.title} onClose={() => finish(false)}>
          <p className="mb-5 text-muted">{confirmation.message}</p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => finish(false)}>Cancel</Button>
            <Button variant={confirmation.danger ? 'danger' : 'primary'} onClick={() => finish(true)}>
              {confirmation.confirmLabel ?? 'Confirm'}
            </Button>
          </div>
        </Modal>
      )}
    </Context.Provider>
  )
}

export function useFeedback() {
  const context = useContext(Context)
  if (!context) throw new Error('useFeedback must be used within ToastProvider')
  return context
}
