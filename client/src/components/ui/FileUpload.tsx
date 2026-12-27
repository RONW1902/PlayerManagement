import { useState } from 'react'
import type { ImageUpload } from '../../types/guild.ts'
import { errorMessage } from '../../api/api.ts'
import { Button } from './Button.tsx'

export async function prepareImage(file: File): Promise<ImageUpload> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a PNG, JPG, or WEBP image')
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Images must be 10 MB or smaller')
  }
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const isPng = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte)
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  const isWebp =
    String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === 'RIFF' &&
    String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) === 'WEBP'
  const detected = isPng ? 'image/png' : isJpeg ? 'image/jpeg' : isWebp ? 'image/webp' : null
  if (detected !== file.type) {
    throw new Error('The file content does not match a valid PNG, JPG, or WEBP image')
  }

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('The image could not be read')
  }

  const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height))
  let blob: Blob = file
  if (scale < 1 || file.size > 3 * 1024 * 1024) {
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) {
      bitmap.close()
      throw new Error('The image could not be resized')
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => result ? resolve(result) : reject(new Error('The image could not be resized')), 'image/webp', 0.9)
    })
  }
  bitmap.close()

  const preview = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('The image could not be read'))
    reader.readAsDataURL(blob)
  })
  return {
    content_type: blob.type as ImageUpload['content_type'],
    data: preview.split(',')[1] ?? '',
    preview,
  }
}

export function imagePayload(image: ImageUpload) {
  return { content_type: image.content_type, data: image.data }
}

export function FileUpload({
  value,
  existingUrl,
  onChange,
  required = false,
}: {
  value: ImageUpload | null
  existingUrl?: string
  onChange: (image: ImageUpload | null) => void
  required?: boolean
}) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const preview = value?.preview ?? existingUrl

  return (
    <div className="space-y-2">
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        required={required && !value}
        className="field text-sm"
        onChange={async (event) => {
          const file = event.target.files?.[0]
          if (!file) return
          setBusy(true)
          setError(null)
          try {
            onChange(await prepareImage(file))
          } catch (err) {
            setError(errorMessage(err))
            event.target.value = ''
          } finally {
            setBusy(false)
          }
        }}
      />
      <p className="text-xs font-light text-muted">
        {busy ? 'Preparing image...' : 'PNG, JPG, or WEBP, up to 10 MB. Large images are resized automatically.'}
      </p>
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      {preview && (
        <div className="flex items-center gap-3">
          <img src={preview} alt="Selected preview" className="h-20 w-28 rounded-lg object-cover" />
          <Button variant="ghost" size="sm" onClick={() => onChange(null)}>Remove image</Button>
        </div>
      )}
    </div>
  )
}
