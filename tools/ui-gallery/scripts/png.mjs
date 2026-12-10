// PNG 的最小读写 (只用 node:zlib): 读 Chrome 截图写出的 8 位 RGB / RGBA、非隔行 PNG, 写 8 位 RGBA。
// 不用 sharp: 仓库的 lint (kun/inv-image-01) 只许 server/image/ 导入 sharp, 对照页的比对也不需要解码之外的东西
import fs from 'node:fs'
import zlib from 'node:zlib'

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

const paeth = (a, b, c) => {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  if (pa <= pb && pa <= pc) return a
  return pb <= pc ? b : c
}

// 返回 { width, height, data }: data 是逐行的 RGBA 字节
export const readPng = (file) => {
  const buffer = fs.readFileSync(file)
  if (!buffer.subarray(0, 8).equals(SIGNATURE)) {
    throw new Error(`${file} 不是 PNG`)
  }
  let offset = 8
  let header = null
  const idat = []
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset)
    const type = buffer.toString('latin1', offset + 4, offset + 8)
    const body = buffer.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') {
      header = {
        width: body.readUInt32BE(0),
        height: body.readUInt32BE(4),
        bitDepth: body[8],
        colorType: body[9],
        interlace: body[12]
      }
    } else if (type === 'IDAT') {
      idat.push(body)
    } else if (type === 'IEND') {
      break
    }
    offset += 12 + length
  }
  if (!header) throw new Error(`${file} 没有 IHDR`)
  const { width, height, bitDepth, colorType, interlace } = header
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 0
  if (bitDepth !== 8 || channels === 0 || interlace !== 0) {
    throw new Error(
      `${file}: 只支持 8 位 RGB / RGBA 非隔行 (bitDepth=${bitDepth} colorType=${colorType} interlace=${interlace})`
    )
  }
  const raw = zlib.inflateSync(Buffer.concat(idat))
  const stride = width * channels
  const pixels = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    const src = y * (stride + 1) + 1
    const dst = y * stride
    for (let x = 0; x < stride; x++) {
      const value = raw[src + x]
      const left = x >= channels ? pixels[dst + x - channels] : 0
      const up = y > 0 ? pixels[dst - stride + x] : 0
      const upLeft =
        y > 0 && x >= channels ? pixels[dst - stride + x - channels] : 0
      let out
      if (filter === 0) out = value
      else if (filter === 1) out = value + left
      else if (filter === 2) out = value + up
      else if (filter === 3) out = value + ((left + up) >> 1)
      else if (filter === 4) out = value + paeth(left, up, upLeft)
      else throw new Error(`${file}: 未知的行过滤类型 ${filter}`)
      pixels[dst + x] = out & 0xff
    }
  }
  if (channels === 4) return { width, height, data: pixels }
  const rgba = Buffer.alloc(width * height * 4)
  for (let i = 0, j = 0; i < pixels.length; i += 3, j += 4) {
    rgba[j] = pixels[i]
    rgba[j + 1] = pixels[i + 1]
    rgba[j + 2] = pixels[i + 2]
    rgba[j + 3] = 255
  }
  return { width, height, data: rgba }
}

const chunk = (type, body) => {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(body.length, 0)
  head.write(type, 4, 'latin1')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(zlib.crc32(Buffer.concat([head.subarray(4), body])) >>> 0)
  return Buffer.concat([head, body, crc])
}

export const writePng = (file, { width, height, data }) => {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 6
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    data.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  }
  fs.writeFileSync(
    file,
    Buffer.concat([
      SIGNATURE,
      chunk('IHDR', header),
      chunk('IDAT', zlib.deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0))
    ])
  )
}
