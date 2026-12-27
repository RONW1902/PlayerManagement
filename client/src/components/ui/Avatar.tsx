export function Avatar({ name, online = false }: { name: string; online?: boolean }) {
  return (
    <span className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary/50 text-xs font-semibold text-foreground">
      {name.slice(0, 2).toUpperCase()}
      {online && (
        <span className="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full border-2 border-card bg-accent" />
      )}
    </span>
  )
}
