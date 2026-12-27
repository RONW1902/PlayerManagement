import type { ReactNode } from 'react'

export function Badge({
  children,
  tone = 'default',
}: {
  children: ReactNode
  tone?: 'default' | 'success' | 'danger' | 'warning'
}) {
  const tones = {
    default: 'bg-secondary/30 text-muted',
    success: 'bg-accent/15 text-accent',
    danger: 'bg-danger/15 text-danger',
    warning: 'bg-amber-500/15 text-amber-500',
  }
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${tones[tone]}`}>
      {children}
    </span>
  )
}
