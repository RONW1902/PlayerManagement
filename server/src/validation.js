import { z } from 'zod'

export function cleanText(value) {
  return value
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
}

export const text = (max = 150) =>
  z.string().max(max * 2).transform(cleanText).pipe(z.string().min(1).max(max))

export const optionalText = (max = 3000) =>
  z.string().max(max * 2).transform(cleanText).pipe(z.string().max(max))

export const id = z.string().uuid()
export const nullableId = id.nullable().default(null)
export const date = z.string().datetime({ offset: true })
export const color = z.string().regex(/^#[0-9a-fA-F]{6}$/)
export const coordinate = z.number().min(0).max(1)
export const role = z.string().min(1).max(200)
export const rank = z.string().min(1).max(100)
export const masterValue = z.string().min(1).max(200)
export const username = z.string().trim().regex(/^[a-zA-Z0-9_.-]{3,40}$/, 'Username must be 3-40 letters, numbers, dots, dashes, or underscores')

export const characterSchema = z.object({
  name: text(60),
  level: z.coerce.number().int().min(1).max(999),
  job: masterValue,
  role,
})

export function parse(schema, value) {
  return schema.parse(value)
}
