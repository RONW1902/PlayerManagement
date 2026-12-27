import { useEffect, useRef, type ReactNode } from 'react'
import { MoreHorizontal } from 'lucide-react'

export interface MenuItem {
  label: string
  onClick: () => void
  danger?: boolean
}

export function Dropdown({ items, label = 'More actions' }: { items: MenuItem[]; label?: string }): ReactNode {
  const ref = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    function close(event: PointerEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) ref.current.open = false
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && ref.current) ref.current.open = false
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [])

  if (!items.length) return null
  return (
    <details ref={ref} className="relative shrink-0">
      <summary
        aria-label={label}
        className="flex h-8 w-8 cursor-pointer list-none items-center justify-center rounded-full text-muted transition duration-200 hover:bg-secondary/30 hover:text-foreground [&::-webkit-details-marker]:hidden"
      >
        <MoreHorizontal size={18} />
      </summary>
      <div className="absolute right-0 z-30 mt-1 min-w-40 rounded-xl border border-border bg-card p-1 shadow-xl">
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            className={`block w-full rounded-lg px-3 py-2 text-left text-sm transition duration-200 hover:bg-secondary/30 ${item.danger ? 'text-danger' : 'text-foreground'}`}
            onClick={() => {
              if (ref.current) ref.current.open = false
              item.onClick()
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </details>
  )
}
