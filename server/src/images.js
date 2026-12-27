import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { bucket, demoMode, fail, supabase } from './config.js'
import { demo } from './models/guild.js'

export const imageSchema = z.object({
  content_type: z.enum(['image/png', 'image/jpeg', 'image/webp']),
  data: z.string().min(1).max(14 * 1024 * 1024),
})

const signedUrls = new Map()

const extensions = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
}

function jpegOrientation(buffer, start, end) {
  if (end - start < 14 || buffer.toString('ascii', start, start + 6) !== 'Exif\0\0') return 1
  const tiff = start + 6
  const order = buffer.toString('ascii', tiff, tiff + 2)
  if (order !== 'II' && order !== 'MM') return 1
  const little = order === 'II'
  const read16 = (offset) => little ? buffer.readUInt16LE(offset) : buffer.readUInt16BE(offset)
  const read32 = (offset) => little ? buffer.readUInt32LE(offset) : buffer.readUInt32BE(offset)

  const directory = tiff + read32(tiff + 4)
  if (directory + 2 > end) return 1
  const count = read16(directory)
  for (let i = 0; i < count; i++) {
    const entry = directory + 2 + i * 12
    if (entry + 12 > end) break
    if (read16(entry) === 0x0112) return read16(entry + 8)
  }
  return 1
}

function getDimensions(buffer, contentType) {
  if (contentType === 'image/png') {
    if (buffer.length >= 33 && buffer.readUInt32BE(8) === 13 && buffer.toString('ascii', 12, 16) === 'IHDR') {
      return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
    }
  }

  if (contentType === 'image/jpeg') {
    let offset = 2
    let orientation = 1
    while (offset + 1 < buffer.length) {
      if (buffer[offset] !== 0xff) break
      while (offset < buffer.length && buffer[offset] === 0xff) offset++
      if (offset >= buffer.length) break
      const marker = buffer[offset++]
      if (marker === 0xd9 || marker === 0xda) break
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue
      if (offset + 2 > buffer.length) break
      const length = buffer.readUInt16BE(offset)
      const end = offset + length
      if (length < 2 || end > buffer.length) break

      if (marker === 0xe1) orientation = jpegOrientation(buffer, offset + 2, end)
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        if (length < 8) break
        const height = buffer.readUInt16BE(offset + 3)
        const width = buffer.readUInt16BE(offset + 5)
        return orientation >= 5 && orientation <= 8
          ? { width: height, height: width }
          : { width, height }
      }
      offset = end
    }
  }

  if (contentType === 'image/webp' && buffer.length >= 20) {
    const riffEnd = buffer.readUInt32LE(4) + 8
    const chunkEnd = 20 + buffer.readUInt32LE(16)
    if (riffEnd <= buffer.length && chunkEnd <= riffEnd) {
      const chunk = buffer.toString('ascii', 12, 16)
      if (chunk === 'VP8X' && chunkEnd >= 30) {
        return {
          width: buffer.readUIntLE(24, 3) + 1,
          height: buffer.readUIntLE(27, 3) + 1,
        }
      }
      if (chunk === 'VP8 ' && chunkEnd >= 30 && buffer[23] === 0x9d && buffer[24] === 0x01 && buffer[25] === 0x2a) {
        return {
          width: buffer.readUInt16LE(26) & 0x3fff,
          height: buffer.readUInt16LE(28) & 0x3fff,
        }
      }
      if (chunk === 'VP8L' && chunkEnd >= 25 && buffer[20] === 0x2f) {
        const bits = buffer.readUInt32LE(21)
        return {
          width: (bits & 0x3fff) + 1,
          height: ((bits >>> 14) & 0x3fff) + 1,
        }
      }
    }
  }

  return null
}

export async function saveImage(guildId, image) {
  const buffer = Buffer.from(image.data, 'base64')
  if (!buffer.length || buffer.length > 10 * 1024 * 1024) {
    fail(400, 'Images must be smaller than 10 MB')
  }

  const isPng = buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
  const isWebp = buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP'
  const detected = isPng ? 'image/png' : isJpeg ? 'image/jpeg' : isWebp ? 'image/webp' : null
  if (!detected || detected !== image.content_type) {
    fail(400, 'Upload a valid PNG, JPG, or WEBP image')
  }

  const dimensions = getDimensions(buffer, detected)
  if (!dimensions || dimensions.width < 1 || dimensions.height < 1) {
    fail(400, 'The image could not be read')
  }
  if (dimensions.width > 2048 || dimensions.height > 2048) {
    fail(400, 'Images must be resized to 2048 pixels or less on each side')
  }

  const path = `${guildId}/${randomUUID()}.${extensions[detected]}`
  if (demoMode) {
    demo.files.set(path, { buffer, contentType: detected })
  } else {
    const { error } = await supabase.storage
      .from(bucket)
      .upload(path, buffer, { contentType: detected, upsert: false })
    if (error) throw new Error(error.message)
  }
  return {
    image_path: path,
    mime_type: detected,
    file_size: buffer.length,
    width: dimensions.width,
    height: dimensions.height,
  }
}

export async function deleteImage(path) {
  if (!path) return
  signedUrls.delete(path)
  if (demoMode) {
    demo.files.delete(path)
    return
  }
  const { error } = await supabase.storage.from(bucket).remove([path])
  if (error) console.error('Could not delete stored image:', error.message)
}

export async function getImageUrls(paths) {
  const unique = [...new Set(paths.filter(Boolean))]
  const result = {}
  if (demoMode) {
    for (const path of unique) {
      const file = demo.files.get(path)
      if (file) {
        if (!file.dataUrl) {
          file.dataUrl = `data:${file.contentType};base64,${file.buffer.toString('base64')}`
        }
        result[path] = file.dataUrl
      }
    }
    return result
  }

  const now = Date.now()
  const missing = []
  for (const path of unique) {
    const cached = signedUrls.get(path)
    if (cached && cached.expires > now) result[path] = cached.url
    else missing.push(path)
  }
  if (missing.length) {
    const { data, error } = await supabase.storage.from(bucket).createSignedUrls(missing, 3600)
    if (error) throw new Error(error.message)
    for (const item of data ?? []) {
      if (item.signedUrl) {
        result[item.path] = item.signedUrl
        signedUrls.set(item.path, { url: item.signedUrl, expires: now + 50 * 60 * 1000 })
      }
    }
  }
  return result
}
