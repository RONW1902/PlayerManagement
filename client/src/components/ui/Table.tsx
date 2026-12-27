import type { ReactNode } from 'react'

export function Table<T extends { id: string }>({
  columns,
  rows,
  onRowClick,
}: {
  columns: { key: string; header: string; render: (row: T) => ReactNode }[]
  rows: T[]
  onRowClick?: (row: T) => void
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-border text-xs font-light text-muted">
            {columns.map((column) => (
              <th key={column.key} scope="col" className="px-3 py-3 font-light whitespace-nowrap">{column.header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.id}
              className={`border-b border-border transition duration-200 last:border-0 hover:bg-secondary/10 ${onRowClick ? 'cursor-pointer' : ''}`}
              onClick={onRowClick ? (event) => {
                if ((event.target as HTMLElement).closest('a, button, input, select, textarea')) return
                onRowClick(row)
              } : undefined}
            >
              {columns.map((column) => (
                <td key={column.key} className="px-3 py-3 whitespace-nowrap">{column.render(row)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
