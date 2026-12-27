import type { ButtonHTMLAttributes } from 'react'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'default' | 'sm' | 'icon'
}

export function Button({
  variant = 'primary',
  size = 'default',
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  const variants = {
    primary: 'bg-gradient-to-r from-[#227a68] to-[#2fbf8a] text-white shadow-sm hover:brightness-110',
    secondary: 'border border-border bg-card text-foreground hover:border-accent/40',
    ghost: 'text-muted hover:bg-secondary/20 hover:text-foreground',
    danger: 'border border-danger/30 bg-danger/10 text-danger hover:bg-danger/20',
  }
  const sizes = {
    default: 'min-h-10 px-4 py-2',
    sm: 'min-h-8 px-3 py-1 text-xs',
    icon: 'h-9 w-9 p-0',
  }
  return (
    <button
      type={type}
      className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-medium transition duration-200 disabled:pointer-events-none disabled:opacity-50 ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    />
  )
}
